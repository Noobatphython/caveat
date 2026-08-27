// Bundles the eval suite with esbuild (already present as a Vite dependency) and runs it.
// Avoids adding a TypeScript runner just to execute a few hundred lines of tests.
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "caveat-evals-"));
const out = join(dir, "run.mjs");

await build({
  entryPoints: ["evals/run.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "esm",
  outfile: out,
  external: ["node:*"],
  define: { "import.meta.env": "undefined" },
  logLevel: "warning",
});

try {
  await import(pathToFileURL(out).href);
} finally {
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
}
