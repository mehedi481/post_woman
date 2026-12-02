import "server-only";
import {
  REDACTED,
  redactAuth,
  requestAuthSchema,
  workspaceRoleCan,
  type RequestAuth,
  type VariableInput,
  type VariableView,
  type WorkspaceRoleName,
} from "@post-woman/shared";
import { aad, decrypt, decryptJson, encrypt, encryptJson } from "@/server/crypto";

export function canReadSecrets(role: WorkspaceRoleName) {
  return workspaceRoleCan(role, "secret:read");
}

export function encryptRequestAuth(auth: RequestAuth, workspaceId: string) {
  return encryptJson(auth, aad.requestAuth(workspaceId));
}

export function decryptRequestAuth(enc: string, workspaceId: string): RequestAuth {
  return requestAuthSchema.parse(decryptJson(enc, aad.requestAuth(workspaceId)));
}

export function encryptContainerAuth(auth: RequestAuth, workspaceId: string) {
  return encryptJson(auth, aad.containerAuth(workspaceId));
}

export function decryptContainerAuth(enc: string | null, workspaceId: string): RequestAuth {
  if (!enc) return { type: "inherit" };
  return requestAuthSchema.parse(decryptJson(enc, aad.containerAuth(workspaceId)));
}

/** Auth as presented to a user: credentials hidden unless they may read secrets. */
export function presentAuth(auth: RequestAuth, role: WorkspaceRoleName) {
  if (canReadSecrets(role)) return { auth, authRedacted: false };
  const redacted = redactAuth(auth);
  return { auth: redacted, authRedacted: JSON.stringify(redacted) !== JSON.stringify(auth) };
}

interface StoredVariable {
  id: string;
  key: string;
  initialValue: string | null;
  initialValueEnc: string | null;
  isSecret: boolean;
  enabled: boolean;
  description: string | null;
  currentValues?: { valueEnc: string }[];
}

export function variableInitialValue(v: StoredVariable, workspaceId: string): string {
  if (v.isSecret)
    return v.initialValueEnc ? decrypt(v.initialValueEnc, aad.variable(workspaceId)) : "";
  return v.initialValue ?? "";
}

export function variableCurrentValue(
  v: StoredVariable,
  userId: string,
  workspaceId: string,
): string | null {
  const cv = v.currentValues?.[0];
  return cv ? decrypt(cv.valueEnc, aad.currentValue(userId, workspaceId)) : null;
}

/** Converts a stored variable to its client view, hiding secret values when not allowed. */
export function presentVariable(
  v: StoredVariable,
  role: WorkspaceRoleName,
  userId: string,
  workspaceId: string,
): VariableView {
  const current = variableCurrentValue(v, userId, workspaceId);
  if (v.isSecret && !canReadSecrets(role)) {
    return {
      id: v.id,
      key: v.key,
      initialValue: null,
      // A user's own current value is theirs to see.
      currentValue: current,
      isSecret: true,
      enabled: v.enabled,
      description: v.description,
      redacted: true,
    };
  }
  return {
    id: v.id,
    key: v.key,
    initialValue: variableInitialValue(v, workspaceId),
    currentValue: current,
    isSecret: v.isSecret,
    enabled: v.enabled,
    description: v.description,
    redacted: false,
  };
}

/**
 * Computes the stored columns for a variable input. For secrets, a null/REDACTED initial
 * value keeps the previously stored ciphertext (so editors don't have to resend secrets).
 */
export function storeVariableValue(
  input: VariableInput,
  previous: StoredVariable | undefined,
  workspaceId: string,
): { initialValue: string | null; initialValueEnc: string | null } {
  const keep = input.initialValue === null || input.initialValue === REDACTED;
  if (input.isSecret) {
    if (keep) {
      if (previous?.isSecret)
        return { initialValue: null, initialValueEnc: previous.initialValueEnc };
      if (previous && !previous.isSecret) {
        return {
          initialValue: null,
          initialValueEnc: encrypt(previous.initialValue ?? "", aad.variable(workspaceId)),
        };
      }
      return { initialValue: null, initialValueEnc: encrypt("", aad.variable(workspaceId)) };
    }
    return {
      initialValue: null,
      initialValueEnc: encrypt(input.initialValue!, aad.variable(workspaceId)),
    };
  }
  if (keep && previous)
    return { initialValue: variableInitialValue(previous, workspaceId), initialValueEnc: null };
  return { initialValue: input.initialValue ?? "", initialValueEnc: null };
}
