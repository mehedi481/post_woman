// Copies Monaco's AMD build into public/ so the editor is self-hosted (no CDN at runtime).
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { realpathSync } from "node:fs";
import path from "node:path";

// The package's "exports" map hides package.json, so locate it via node_modules directly.
const pkgDir = realpathSync(path.resolve(import.meta.dirname, "../node_modules/monaco-editor"));
const pkgJson = path.join(pkgDir, "package.json");
const { version } = JSON.parse(readFileSync(pkgJson, "utf8"));
const src = path.join(path.dirname(pkgJson), "min", "vs");
const destRoot = path.resolve(import.meta.dirname, "../public/monaco");
const dest = path.join(destRoot, "vs");
const stamp = path.join(destRoot, ".version");

if (existsSync(stamp) && readFileSync(stamp, "utf8") === version) process.exit(0);
rmSync(destRoot, { recursive: true, force: true });
mkdirSync(destRoot, { recursive: true });
cpSync(src, dest, { recursive: true });
writeFileSync(stamp, version);
console.log(`monaco-editor ${version} copied to public/monaco/vs`);
