import { z } from "zod";

/** Contract for running user scripts in the execution service sandbox. */

export const SCRIPT_SCOPES = ["global", "collection", "environment", "local"] as const;
export type ScriptScope = (typeof SCRIPT_SCOPES)[number];

const varMap = z.record(z.string(), z.string());

export const scriptRequestViewSchema = z.object({
  method: z.string(),
  url: z.string(),
  headers: z.array(z.tuple([z.string(), z.string()])),
  body: z.string().nullable(),
});
export type ScriptRequestView = z.infer<typeof scriptRequestViewSchema>;

export const runScriptsInputSchema = z.object({
  phase: z.enum(["pre", "post"]),
  scripts: z
    .array(z.object({ label: z.string().max(300), source: z.string().max(100_000) }))
    .max(40),
  variables: z.object({ global: varMap, collection: varMap, environment: varMap, local: varMap }),
  request: scriptRequestViewSchema,
  response: z
    .object({
      status: z.number().int(),
      statusText: z.string(),
      headers: z.array(z.tuple([z.string(), z.string()])),
      bodyText: z.string(),
      responseTimeMs: z.number(),
      size: z.number(),
    })
    .nullable(),
  timeoutMs: z.number().int().min(50).max(10_000).default(3000),
});
export type RunScriptsInput = z.infer<typeof runScriptsInputSchema>;

export interface VariableChange {
  scope: ScriptScope;
  key: string;
  /** null = unset */
  value: string | null;
}

export interface TestResultView {
  name: string;
  passed: boolean;
  error?: string;
}

export interface ScriptLog {
  level: "log" | "info" | "warn" | "error";
  message: string;
}

export interface RunScriptsResult {
  variableChanges: VariableChange[];
  /** Pre-request phase: the (possibly modified) request. */
  request: ScriptRequestView | null;
  tests: TestResultView[];
  logs: ScriptLog[];
  errors: string[];
}

export const MAX_SCRIPT_RESPONSE_TEXT = 2 * 1024 * 1024;
