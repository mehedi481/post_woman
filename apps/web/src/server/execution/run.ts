import "server-only";
import {
  buildExecution,
  createResolver,
  maskSecrets,
  mergeVariableLayers,
  MAX_SCRIPT_RESPONSE_TEXT,
  stripTransientData,
  unredactAuth,
  type ExecutionResult,
  type RequestAuth,
  type RequestDraft,
  type RunScriptsResult,
} from "@post-woman/shared";
import { workspaceRoleCan } from "@post-woman/shared";
import type { WorkspaceAccess } from "@/server/authz/workspace";
import { canReadSecrets } from "@/server/collections/secure-fields";
import { loadJar, persistSetCookies } from "@/server/cookies/service";
import { recordHistory } from "@/server/history/service";
import { logger } from "@/server/logger";
import { loadProxyForExecution } from "@/server/proxy/service";
import { executeViaService } from "./client";
import {
  loadSavedContext,
  loadVariableContext,
  resolveInheritedAuth,
  type SavedContext,
} from "./context";
import {
  applyRequestMutation,
  collectScripts,
  flatLayers,
  maskScriptResult,
  persistVariableChanges,
  runScriptsViaService,
} from "./scripts";

export interface RunExecutionInput {
  userId: string;
  access: WorkspaceAccess;
  draft: RequestDraft;
  requestId: string | null;
  environmentId: string | null;
  signal: AbortSignal;
  /** Name to record in history. */
  name?: string;
  recordInHistory?: boolean;
}

export interface ScriptReport {
  tests: RunScriptsResult["tests"];
  logs: RunScriptsResult["logs"];
  errors: string[];
}

export interface RunExecutionResult {
  result: ExecutionResult;
  warnings: string[];
  scripts: ScriptReport | null;
}

function failure(code: "INVALID_URL", message: string): ExecutionResult {
  return {
    ok: false,
    error: { code, message },
    timings: { ttfbMs: null, totalMs: 0 },
    redirects: [],
  };
}

function decodeBody(b64: string): string {
  const buf = Buffer.from(b64, "base64");
  return buf.subarray(0, MAX_SCRIPT_RESPONSE_TEXT).toString("utf8");
}

/**
 * Full execution pipeline for one request:
 * pre-request scripts → variable resolution → auth → cookies/proxy → HTTP → cookies →
 * test scripts → variable persistence → history.
 */
export async function runExecution(input: RunExecutionInput): Promise<RunExecutionResult> {
  const workspaceId = input.access.workspace.id;
  const caller = { userId: input.userId, workspaceId };
  const mayReadSecrets = canReadSecrets(input.access.role);
  const canWriteShared = workspaceRoleCan(input.access.role, "resource:write") && mayReadSecrets;
  const warnings: string[] = [];
  let draft = input.draft;
  let saved: SavedContext | null = null;
  if (input.requestId) saved = await loadSavedContext(workspaceId, input.requestId);

  // Users who cannot read secrets received REDACTED placeholders; restore stored credentials.
  if (saved && !mayReadSecrets)
    draft = { ...draft, auth: unredactAuth(draft.auth, saved.storedAuth) };

  const varCtx = await loadVariableContext({
    userId: input.userId,
    workspaceId,
    collectionId: saved?.collectionId ?? null,
    environmentId: input.environmentId,
  });
  const scripts = await collectScripts(saved, draft);
  const report: ScriptReport = { tests: [], logs: [], errors: [] };
  const secretValues = () =>
    Object.values(varCtx.layers).flatMap((layer) =>
      Object.values(layer ?? {})
        .filter((v) => v.secret && v.value.length >= 3)
        .map((v) => v.value),
    );

  // ── Pre-request scripts ─────────────────────────────────
  if (scripts.pre.length) {
    const pre = await runScriptsViaService(
      caller,
      {
        phase: "pre",
        scripts: scripts.pre,
        variables: flatLayers(varCtx.layers),
        request: {
          method: draft.method,
          url: draft.url,
          headers: draft.headers
            .filter((h) => h.enabled && h.key.trim())
            .map((h) => [h.key, h.value] as [string, string]),
          body: draft.body.mode === "raw" ? draft.body.content : null,
        },
        response: null,
        timeoutMs: 3000,
      },
      input.signal,
    );
    draft = applyRequestMutation(draft, pre.request);
    warnings.push(
      ...(await persistVariableChanges(pre.variableChanges, varCtx, {
        userId: input.userId,
        workspaceId,
        canWriteShared,
      })),
    );
    report.logs.push(...pre.logs);
    report.errors.push(...pre.errors);
  }

  let effectiveAuth: RequestAuth = draft.auth;
  if (draft.auth.type === "inherit") {
    effectiveAuth = saved
      ? (await resolveInheritedAuth(workspaceId, saved.collectionId, saved.folderId)).auth
      : { type: "none" };
  }

  const resolver = createResolver(mergeVariableLayers(varCtx.layers));
  const built = buildExecution(draft, effectiveAuth, resolver.resolve);
  if (resolver.unresolved.size > 0) {
    warnings.push(
      `Unresolved variables: ${[...resolver.unresolved].map((v) => `{{${v}}}`).join(", ")}. They were sent as literal text.`,
    );
  }

  let result: ExecutionResult;
  let sentUrl = draft.url;
  if (!built.ok) {
    result = failure("INVALID_URL", built.error);
  } else {
    sentUrl = built.request.url;
    const [cookies, proxy] = await Promise.all([
      loadJar(input.userId, workspaceId),
      loadProxyForExecution(workspaceId),
    ]);
    result = await executeViaService(caller, { ...built.request, cookies, proxy }, input.signal);
    if (result.ok && result.setCookies.length) {
      try {
        await persistSetCookies(input.userId, workspaceId, result.setCookies);
      } catch (err) {
        logger.error("failed to store cookies", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // ── Test scripts ────────────────────────────────────────
  if (scripts.test.length && result.ok) {
    const post = await runScriptsViaService(
      caller,
      {
        phase: "post",
        scripts: scripts.test,
        variables: flatLayers(varCtx.layers),
        request: {
          method: result.sentRequest.method,
          url: result.sentRequest.url,
          headers: result.sentRequest.headers,
          body: draft.body.mode === "raw" ? resolver.resolve(draft.body.content) : null,
        },
        response: {
          status: result.status,
          statusText: result.statusText,
          headers: result.headers,
          bodyText: decodeBody(result.bodyBase64),
          responseTimeMs: result.timings.totalMs,
          size: result.size,
        },
        timeoutMs: 3000,
      },
      input.signal,
    );
    warnings.push(
      ...(await persistVariableChanges(post.variableChanges, varCtx, {
        userId: input.userId,
        workspaceId,
        canWriteShared,
      })),
    );
    report.tests.push(...post.tests);
    report.logs.push(...post.logs);
    report.errors.push(...post.errors);
  } else if (scripts.test.length && !result.ok) {
    report.errors.push("Tests were not run because the request failed.");
  }

  // Secrets from variables must not be echoed back to users who may not read them.
  const secrets = [...new Set([...resolver.secrets, ...secretValues()])];
  if (!mayReadSecrets && secrets.length) {
    if (result.ok) {
      result = {
        ...result,
        sentRequest: {
          ...result.sentRequest,
          url: maskSecrets(result.sentRequest.url, secrets),
          headers: result.sentRequest.headers.map(
            ([k, v]) => [k, maskSecrets(v, secrets)] as [string, string],
          ),
        },
      };
    }
    Object.assign(
      report,
      maskScriptResult({ ...report, variableChanges: [], request: null }, secrets),
    );
  }

  if (
    input.recordInHistory !== false &&
    !(result.ok === false && result.error.code === "CANCELLED")
  ) {
    try {
      await recordHistory({
        workspaceId,
        userId: input.userId,
        requestId: saved?.requestId ?? null,
        name: input.name ?? saved?.name ?? "Untitled request",
        draft: stripTransientData(input.draft),
        method: draft.method,
        url: maskSecrets(sentUrl, secrets),
        status: result.ok ? result.status : null,
        errorCode: result.ok ? null : result.error.code,
        durationMs: result.timings.totalMs,
        responseSize: result.ok ? result.size : 0,
        tests: report.tests,
      });
    } catch (err) {
      logger.error("failed to record history", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const hadScripts = scripts.pre.length > 0 || scripts.test.length > 0;
  return { result, warnings, scripts: hadScripts ? report : null };
}
