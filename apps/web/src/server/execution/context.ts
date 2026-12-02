import "server-only";
import {
  mergeVariableLayers,
  type RequestAuth,
  type ResolvedVariable,
  type VariableLayers,
} from "@post-woman/shared";
import { folderChain } from "@/server/collections/access";
import {
  decryptContainerAuth,
  decryptRequestAuth,
  variableCurrentValue,
  variableInitialValue,
} from "@/server/collections/secure-fields";
import { db } from "@/server/db";
import { ensureGlobals } from "@/server/environments/service";
import { notFound } from "@/server/errors";

export interface InheritedAuth {
  auth: RequestAuth;
  source: { kind: "folder" | "collection"; id: string; name: string } | null;
}

/** Walks folder chain then collection to find the auth a request inherits. */
export async function resolveInheritedAuth(
  workspaceId: string,
  collectionId: string,
  folderId: string | null,
): Promise<InheritedAuth> {
  for (const f of await folderChain(folderId)) {
    const auth = decryptContainerAuth(f.authConfigEnc, workspaceId);
    if (auth.type !== "inherit")
      return { auth, source: { kind: "folder", id: f.id, name: f.name } };
  }
  const c = await db().collection.findUnique({
    where: { id: collectionId },
    select: { id: true, name: true, authConfigEnc: true },
  });
  if (c) {
    const auth = decryptContainerAuth(c.authConfigEnc, workspaceId);
    if (auth.type !== "inherit")
      return { auth, source: { kind: "collection", id: c.id, name: c.name } };
  }
  return { auth: { type: "none" }, source: null };
}

export interface SavedContext {
  requestId: string;
  collectionId: string;
  folderId: string | null;
  name: string;
  storedAuth: RequestAuth;
}

/** Loads the saved request a draft belongs to, verifying it is in the same workspace. */
export async function loadSavedContext(
  workspaceId: string,
  requestId: string,
): Promise<SavedContext> {
  const r = await db().request.findFirst({
    where: { id: requestId, workspaceId, deletedAt: null, collection: { deletedAt: null } },
  });
  if (!r) throw notFound("Request");
  return {
    requestId: r.id,
    collectionId: r.collectionId,
    folderId: r.folderId,
    name: r.name,
    storedAuth: decryptRequestAuth(r.authConfigEnc, workspaceId),
  };
}

type VarRow = Parameters<typeof variableInitialValue>[0] & {
  currentValues: { valueEnc: string }[];
};

function layerFrom(rows: VarRow[], userId: string, workspaceId: string) {
  const out: Record<string, { value: string; secret: boolean }> = {};
  for (const v of rows) {
    if (!v.enabled) continue;
    const current = variableCurrentValue(v, userId, workspaceId);
    out[v.key] = { value: current ?? variableInitialValue(v, workspaceId), secret: v.isSecret };
  }
  return out;
}

export interface VariableContext {
  layers: VariableLayers;
  globalsEnvironmentId: string;
  environmentId: string | null;
  collectionId: string | null;
}

/** Loads variable layers for an execution (Global, Collection, Environment, Local). */
export async function loadVariableContext(opts: {
  userId: string;
  workspaceId: string;
  collectionId: string | null;
  environmentId: string | null;
  local?: Record<string, string>;
}): Promise<VariableContext> {
  const { userId, workspaceId } = opts;
  const include = { currentValues: { where: { userId }, select: { valueEnc: true } } } as const;
  const globals = await ensureGlobals(workspaceId);
  const [globalVars, collectionVars, envVars] = await Promise.all([
    db().environmentVariable.findMany({ where: { environmentId: globals.id }, include }),
    opts.collectionId
      ? db().collectionVariable.findMany({ where: { collectionId: opts.collectionId }, include })
      : Promise.resolve([]),
    opts.environmentId
      ? db()
          .environment.findFirst({
            where: { id: opts.environmentId, workspaceId, deletedAt: null, kind: "STANDARD" },
          })
          .then((env) => {
            if (!env) throw notFound("Environment");
            return db().environmentVariable.findMany({ where: { environmentId: env.id }, include });
          })
      : Promise.resolve([]),
  ]);
  const layers: VariableLayers = {
    global: layerFrom(globalVars, userId, workspaceId),
    collection: layerFrom(collectionVars, userId, workspaceId),
    environment: layerFrom(envVars, userId, workspaceId),
    local: Object.fromEntries(Object.entries(opts.local ?? {}).map(([k, v]) => [k, { value: v }])),
  };
  return {
    layers,
    globalsEnvironmentId: globals.id,
    environmentId: opts.environmentId,
    collectionId: opts.collectionId,
  };
}

/** Builds the merged variable lookup: Global → Collection → Environment → Local. */
export async function loadVariables(
  opts: Parameters<typeof loadVariableContext>[0],
): Promise<Map<string, ResolvedVariable>> {
  return mergeVariableLayers((await loadVariableContext(opts)).layers);
}
