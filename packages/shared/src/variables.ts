import { z } from "zod";

/**
 * Variable interpolation for `{{name}}` templates.
 *
 * Precedence (lowest → highest): Global → Collection → Environment → Local.
 * Local variables are set at run time (e.g. by scripts) and win over everything.
 * Dynamic variables start with `$` (e.g. `{{$guid}}`) and are generated per occurrence.
 */

export const VARIABLE_PATTERN = /\{\{\s*([^{}\s]+?)\s*\}\}/g;

export const variableKeySchema = z
  .string()
  .trim()
  .min(1, "Variable name is required")
  .max(255)
  .regex(/^[^{}\s]+$/, "Variable names cannot contain spaces or braces");

export const variableInputSchema = z.object({
  id: z.string().max(32).optional(),
  key: variableKeySchema,
  /** Shared initial value. For secrets, null means "keep the stored value unchanged". */
  initialValue: z.string().max(100_000).nullable(),
  /** Per-user current value; null clears it, undefined leaves it unchanged. */
  currentValue: z.string().max(100_000).nullable().optional(),
  isSecret: z.boolean(),
  enabled: z.boolean(),
  description: z.string().max(1000).optional(),
});
export type VariableInput = z.infer<typeof variableInputSchema>;

/** A variable as sent to clients. Secret values are null for users without secret access. */
export interface VariableView {
  id: string;
  key: string;
  initialValue: string | null;
  currentValue: string | null;
  isSecret: boolean;
  enabled: boolean;
  description: string | null;
  /** True when the value exists but is hidden from this user. */
  redacted: boolean;
}

export type VariableScope = "global" | "collection" | "environment" | "local";

export interface ResolvedVariable {
  value: string;
  scope: VariableScope;
  secret: boolean;
}

export type VariableLayers = Partial<
  Record<VariableScope, Record<string, { value: string; secret?: boolean }>>
>;

const ORDER: VariableScope[] = ["global", "collection", "environment", "local"];

/** Merges layers by precedence into a single lookup table. */
export function mergeVariableLayers(layers: VariableLayers): Map<string, ResolvedVariable> {
  const out = new Map<string, ResolvedVariable>();
  for (const scope of ORDER) {
    for (const [key, v] of Object.entries(layers[scope] ?? {})) {
      out.set(key, { value: v.value, scope, secret: v.secret ?? false });
    }
  }
  return out;
}

const ALNUM = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

function randomInt(min: number, max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return min + (buf[0]! % (max - min + 1));
}

function randomString(len: number): string {
  let s = "";
  for (let i = 0; i < len; i++) s += ALNUM[randomInt(0, ALNUM.length - 1)];
  return s;
}

export const DYNAMIC_VARIABLES: Record<string, { description: string; generate: () => string }> = {
  $guid: { description: "Random UUID v4", generate: () => crypto.randomUUID() },
  $randomUUID: { description: "Random UUID v4", generate: () => crypto.randomUUID() },
  $timestamp: {
    description: "Current Unix timestamp (seconds)",
    generate: () => String(Math.floor(Date.now() / 1000)),
  },
  $timestampMs: {
    description: "Current Unix timestamp (milliseconds)",
    generate: () => String(Date.now()),
  },
  $isoTimestamp: {
    description: "Current time, ISO 8601",
    generate: () => new Date().toISOString(),
  },
  $randomInt: { description: "Random integer 0–1000", generate: () => String(randomInt(0, 1000)) },
  $randomString: {
    description: "Random 16-character alphanumeric string",
    generate: () => randomString(16),
  },
  $randomEmail: {
    description: "Random email address",
    generate: () => `user.${randomString(8).toLowerCase()}@example.com`,
  },
  $randomBoolean: { description: "true or false", generate: () => String(randomInt(0, 1) === 1) },
};

export interface InterpolationResult {
  value: string;
  unresolved: string[];
  /** Secret values that were substituted (used to mask echoes of the request). */
  secretsUsed: string[];
}

const MAX_DEPTH = 5;

/** Replaces `{{name}}` references. Nested references in values are resolved (bounded depth). */
export function interpolate(
  template: string,
  vars: Map<string, ResolvedVariable>,
): InterpolationResult {
  const unresolved = new Set<string>();
  const secretsUsed = new Set<string>();

  const run = (text: string, depth: number, stack: string[]): string =>
    text.replace(VARIABLE_PATTERN, (match, rawName: string) => {
      const name = rawName.trim();
      const dynamic = DYNAMIC_VARIABLES[name];
      if (name.startsWith("$") && dynamic) return dynamic.generate();
      const v = vars.get(name);
      if (!v) {
        unresolved.add(name);
        return match;
      }
      if (v.secret && v.value !== "") secretsUsed.add(v.value);
      if (depth >= MAX_DEPTH || stack.includes(name)) return v.value; // cycle or too deep: stop
      return run(v.value, depth + 1, [...stack, name]);
    });

  const value = run(template, 0, []);
  return { value, unresolved: [...unresolved], secretsUsed: [...secretsUsed] };
}

/** Creates a resolver function plus accumulators, for use with buildExecution(). */
export function createResolver(vars: Map<string, ResolvedVariable>) {
  const unresolved = new Set<string>();
  const secrets = new Set<string>();
  const resolve = (s: string) => {
    if (!s.includes("{{")) return s;
    const r = interpolate(s, vars);
    r.unresolved.forEach((u) => unresolved.add(u));
    r.secretsUsed.forEach((x) => secrets.add(x));
    return r.value;
  };
  return { resolve, unresolved, secrets };
}

/** Lists variable names referenced by a template (excluding dynamic ones). */
export function referencedVariables(template: string): string[] {
  const out = new Set<string>();
  for (const m of template.matchAll(VARIABLE_PATTERN)) {
    const name = m[1]!.trim();
    if (!name.startsWith("$")) out.add(name);
  }
  return [...out];
}

/** Replaces every occurrence of each secret with a mask (for echoing requests to users). */
export function maskSecrets(text: string, secrets: Iterable<string>, mask = "••••••"): string {
  let out = text;
  for (const s of [...secrets].filter((x) => x.length >= 3).sort((a, b) => b.length - a.length)) {
    out = out.split(s).join(mask);
  }
  return out;
}
