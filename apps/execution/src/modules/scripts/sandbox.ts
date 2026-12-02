import { newQuickJSWASMModule, shouldInterruptAfterDeadline } from "quickjs-emscripten";
import type { RunScriptsInput, RunScriptsResult } from "@post-woman/shared";
import { PRELUDE } from "./prelude";

/**
 * Runs user scripts inside QuickJS compiled to WebAssembly (ADR-010).
 * Isolation properties:
 *  - Separate JS heap in WASM linear memory; no Node APIs, no host functions exposed.
 *  - Memory limit per run; CPU time limit via interrupt handler (wall-clock deadline).
 *  - Fresh WASM module instance per run (~1.5 ms): even a QuickJS abort (e.g. after stack
 *    exhaustion) only destroys that instance, never affecting other runs or the server.
 * Script errors and limit violations are reported, never thrown to the server.
 */

const MEMORY_LIMIT = 32 * 1024 * 1024;
const MAX_STACK = 512 * 1024;

function errorMessage(dumped: unknown): string {
  if (dumped && typeof dumped === "object") {
    const e = dumped as { name?: string; message?: string };
    if (e.message === "interrupted") return "Script timed out";
    return `${e.name ?? "Error"}: ${e.message ?? String(dumped)}`;
  }
  return String(dumped);
}

export async function runScripts(input: RunScriptsInput): Promise<RunScriptsResult> {
  const QuickJS = await newQuickJSWASMModule();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(MEMORY_LIMIT);
  runtime.setMaxStackSize(MAX_STACK);
  const deadline = Date.now() + input.timeoutMs;
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));
  const ctx = runtime.newContext();
  const errors: string[] = [];

  try {
    const inputHandle = ctx.newString(JSON.stringify(input));
    ctx.setProp(ctx.global, "__INPUT__", inputHandle);
    inputHandle.dispose();

    const prelude = ctx.evalCode(PRELUDE, "prelude.js");
    if (prelude.error) {
      const msg = errorMessage(ctx.dump(prelude.error));
      prelude.error.dispose();
      throw new Error(`Sandbox initialization failed: ${msg}`);
    }
    prelude.value.dispose();

    for (const script of input.scripts) {
      if (!script.source.trim()) continue;
      if (Date.now() > deadline) {
        errors.push(`${script.label}: Script timed out`);
        break;
      }
      // Each script runs in its own function scope so declarations don't collide.
      const r = ctx.evalCode(`(function(){\n${script.source}\n})();`, `${script.label}.js`);
      if (r.error) {
        errors.push(`${script.label}: ${errorMessage(ctx.dump(r.error))}`);
        r.error.dispose();
        if (Date.now() > deadline) break;
      } else {
        r.value.dispose();
      }
      // Run microtasks (promise callbacks) within the same limits.
      const jobs = runtime.executePendingJobs(1000);
      if (jobs.error) {
        errors.push(`${script.label}: ${errorMessage(ctx.dump(jobs.error))}`);
        jobs.error.dispose();
      }
    }

    // Collect results with a fresh short deadline so a timed-out script still reports.
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + 500));
    const fin = ctx.evalCode("__finish__()", "finish.js");
    if (fin.error) {
      const msg = errorMessage(ctx.dump(fin.error));
      fin.error.dispose();
      return {
        variableChanges: [],
        request: null,
        tests: [],
        logs: [],
        errors: [...errors, `Could not collect script results: ${msg}`],
      };
    }
    const json = ctx.getString(fin.value);
    fin.value.dispose();
    const out = JSON.parse(json) as RunScriptsResult;
    return { ...out, errors: [...errors, ...(out.errors ?? [])] };
  } catch (err) {
    return {
      variableChanges: [],
      request: null,
      tests: [],
      logs: [],
      errors: [...errors, err instanceof Error ? err.message : String(err)],
    };
  } finally {
    // Disposal can abort after limit violations; the module instance is discarded anyway.
    try {
      ctx.dispose();
      runtime.dispose();
    } catch {
      /* instance is garbage-collected */
    }
  }
}
