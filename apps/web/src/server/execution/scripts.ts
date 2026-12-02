import "server-only";
import {
  containerScriptsSchema,
  HTTP_METHODS,
  maskSecrets,
  type RequestDraft,
  type RunScriptsInput,
  type RunScriptsResult,
  type VariableChange,
  type VariableLayers,
} from "@post-woman/shared";
import { signInternalToken } from "@post-woman/shared/server";
import { folderChain } from "@/server/collections/access";
import { aad, encrypt } from "@/server/crypto";
import { db } from "@/server/db";
import { serverEnv } from "@/server/env";
import { createId } from "@/server/ids";
import { logger } from "@/server/logger";
import type { VariableContext } from "./context";

export interface ScriptChain {
  pre: { label: string; source: string }[];
  test: { label: string; source: string }[];
}

/** Scripts run outermost first: collection → folders (outer → inner) → request. */
export async function collectScripts(
  saved: { collectionId: string; folderId: string | null } | null,
  draft: RequestDraft,
): Promise<ScriptChain> {
  const chain: ScriptChain = { pre: [], test: [] };
  if (saved) {
    const c = await db().collection.findUnique({
      where: { id: saved.collectionId },
      select: { name: true, scripts: true },
    });
    if (c) {
      const s = containerScriptsSchema.parse(c.scripts ?? {});
      if (s.preRequest.trim())
        chain.pre.push({ label: `Collection "${c.name}" pre-request`, source: s.preRequest });
      if (s.test.trim()) chain.test.push({ label: `Collection "${c.name}" tests`, source: s.test });
    }
    const folders = (await folderChain(saved.folderId)).reverse();
    for (const f of folders) {
      const s = containerScriptsSchema.parse(f.scripts ?? {});
      if (s.preRequest.trim())
        chain.pre.push({ label: `Folder "${f.name}" pre-request`, source: s.preRequest });
      if (s.test.trim()) chain.test.push({ label: `Folder "${f.name}" tests`, source: s.test });
    }
  }
  if (draft.scripts.preRequest.trim())
    chain.pre.push({ label: "Request pre-request", source: draft.scripts.preRequest });
  if (draft.scripts.test.trim())
    chain.test.push({ label: "Request tests", source: draft.scripts.test });
  return chain;
}

export function flatLayers(layers: VariableLayers): RunScriptsInput["variables"] {
  const flat = (m?: Record<string, { value: string }>) =>
    Object.fromEntries(Object.entries(m ?? {}).map(([k, v]) => [k, v.value]));
  return {
    global: flat(layers.global),
    collection: flat(layers.collection),
    environment: flat(layers.environment),
    local: flat(layers.local),
  };
}

export async function runScriptsViaService(
  caller: { userId: string; workspaceId: string },
  input: RunScriptsInput,
  signal: AbortSignal,
): Promise<RunScriptsResult> {
  const env = serverEnv();
  const token = signInternalToken(env.INTERNAL_SERVICE_SECRET, {
    sub: caller.userId,
    wid: caller.workspaceId,
    aud: "http",
  });
  try {
    const res = await fetch(new URL("/v1/scripts/run", env.EXECUTION_URL), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
      signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as RunScriptsResult;
  } catch (err) {
    if (signal.aborted) throw err;
    logger.error("script service error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      variableChanges: [],
      request: null,
      tests: [],
      logs: [],
      errors: ["The script sandbox is unavailable. Check that the execution service is running."],
    };
  }
}

/** Applies a pre-request script's request modifications to the draft. */
export function applyRequestMutation(
  draft: RequestDraft,
  mutated: RunScriptsResult["request"],
): RequestDraft {
  if (!mutated) return draft;
  const method = (HTTP_METHODS as readonly string[]).includes(mutated.method)
    ? (mutated.method as RequestDraft["method"])
    : draft.method;
  const headers = mutated.headers.map(([key, value], i) => ({
    id: `script${i}`,
    key,
    value,
    enabled: true,
  }));
  let body = draft.body;
  if (mutated.body !== null) {
    body =
      draft.body.mode === "raw"
        ? { ...draft.body, content: mutated.body }
        : { mode: "raw", language: "text", content: mutated.body };
  }
  return { ...draft, method, url: mutated.url, headers, body };
}

/**
 * Persists variable changes made by scripts. `local` changes apply to this run only.
 * Other scopes update the acting user's *current value* (private to them). Creating new
 * shared variables requires write access; otherwise the value is kept for this run only.
 */
export async function persistVariableChanges(
  changes: VariableChange[],
  ctx: VariableContext,
  opts: { userId: string; workspaceId: string; canWriteShared: boolean },
): Promise<string[]> {
  const warnings: string[] = [];
  for (const change of changes) {
    // Keep the in-memory layers in sync for later phases of this run.
    const layer = (ctx.layers[change.scope] ??= {});
    if (change.value === null) delete layer[change.key];
    else layer[change.key] = { value: change.value, secret: layer[change.key]?.secret ?? false };
    if (change.scope === "local") continue;

    const target =
      change.scope === "global"
        ? { kind: "environment" as const, id: ctx.globalsEnvironmentId }
        : change.scope === "environment"
          ? ctx.environmentId
            ? { kind: "environment" as const, id: ctx.environmentId }
            : null
          : ctx.collectionId
            ? { kind: "collection" as const, id: ctx.collectionId }
            : null;
    if (!target) {
      warnings.push(
        `${change.scope === "environment" ? "No environment is selected" : "The request is not in a collection"}; "${change.key}" was only set for this run.`,
      );
      continue;
    }
    const existing =
      target.kind === "environment"
        ? await db().environmentVariable.findUnique({
            where: { environmentId_key: { environmentId: target.id, key: change.key } },
            select: { id: true },
          })
        : await db().collectionVariable.findUnique({
            where: { collectionId_key: { collectionId: target.id, key: change.key } },
            select: { id: true },
          });
    let variableId = existing?.id;
    if (!variableId) {
      if (change.value === null) continue;
      if (!opts.canWriteShared) {
        warnings.push(
          `You can't create the shared variable "${change.key}"; it was only set for this run.`,
        );
        continue;
      }
      variableId = createId();
      if (target.kind === "environment") {
        await db().environmentVariable.create({
          data: {
            id: variableId,
            environmentId: target.id,
            key: change.key,
            initialValue: "",
            position: 9999,
          },
        });
      } else {
        await db().collectionVariable.create({
          data: {
            id: variableId,
            collectionId: target.id,
            key: change.key,
            initialValue: "",
            position: 9999,
          },
        });
      }
    }
    const fk =
      target.kind === "environment"
        ? { environmentVariableId: variableId }
        : { collectionVariableId: variableId };
    if (change.value === null) {
      await db().variableCurrentValue.deleteMany({ where: { userId: opts.userId, ...fk } });
    } else {
      const valueEnc = encrypt(change.value, aad.currentValue(opts.userId, opts.workspaceId));
      const where =
        target.kind === "environment"
          ? {
              userId_environmentVariableId: {
                userId: opts.userId,
                environmentVariableId: variableId,
              },
            }
          : {
              userId_collectionVariableId: {
                userId: opts.userId,
                collectionVariableId: variableId,
              },
            };
      await db().variableCurrentValue.upsert({
        where,
        update: { valueEnc },
        create: { userId: opts.userId, valueEnc, ...fk },
      });
    }
  }
  return warnings;
}

/** Masks secret values in everything a script run reports back to a user. */
export function maskScriptResult(r: RunScriptsResult, secrets: string[]): RunScriptsResult {
  if (!secrets.length) return r;
  const m = (s: string) => maskSecrets(s, secrets);
  return {
    ...r,
    tests: r.tests.map((t) => ({
      ...t,
      name: m(t.name),
      ...(t.error ? { error: m(t.error) } : {}),
    })),
    logs: r.logs.map((l) => ({ ...l, message: m(l.message) })),
    errors: r.errors.map(m),
  };
}
