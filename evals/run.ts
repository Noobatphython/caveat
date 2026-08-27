// Eval runner. Prints a table and exits non-zero on any failure.
//
//   npm run evals              both suites
//   npm run evals:contract     the deterministic suite only
//   npm run evals:selection    the model-driven suite only
//
// The suites map onto the six failure modes Chrome's WebMCP evals guidance names, plus
// the invariants this product exists to hold. Which mode each case covers is printed
// beside it, and the summary counts by mode, so a gap in coverage is visible.

import { loadFixtures, runCases, type CaseResult } from "./harness.js";
import { cases as contractCases } from "./contract/cases.js";
import { runSelection } from "./selection/runner.js";

const MODE_LABEL: Record<string, string> = {
  "wrong-arguments": "wrong arguments",
  "output-format": "poor output format",
  "runtime-errors": "runtime errors",
  sequencing: "incorrect sequencing",
  "tool-selection": "wrong tool selection",
  invariant: "product invariant",
};

async function main() {
  const which = process.argv.includes("--suite")
    ? process.argv[process.argv.indexOf("--suite") + 1]
    : "all";

  loadFixtures();

  const results: CaseResult[] = [];
  let skipped: string | null = null;

  if (which === "all" || which === "contract") {
    header("Contract suite", "no model, no browser");
    const r = await runCases(contractCases);
    print(r);
    results.push(...r);
  }

  if (which === "all" || which === "selection") {
    header("Selection suite", "drives a model against the real tool layer");
    const s = await runSelection();
    if (s.skipped) {
      skipped = s.skipped;
      console.log(`  skipped. ${s.skipped}\n`);
    } else {
      print(s.results);
      results.push(...s.results);
    }
  }

  summarise(results, skipped);
  process.exit(results.some((r) => !r.pass) ? 1 : 0);
}

function header(title: string, sub: string) {
  console.log(`\n\x1b[1m${title}\x1b[0m  \x1b[2m${sub}\x1b[0m`);
  console.log("─".repeat(78));
}

function print(results: CaseResult[]) {
  for (const r of results) {
    const mark = r.pass ? "\x1b[32mpass\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
    const id = r.id.padEnd(38);
    console.log(`  ${mark}  ${id} \x1b[2m${Math.round(r.ms)}ms\x1b[0m`);
    if (!r.pass) {
      console.log(`        \x1b[2m${r.what}\x1b[0m`);
      for (const line of (r.detail ?? "").split("\n")) {
        console.log(`        \x1b[31m${line}\x1b[0m`);
      }
    }
  }
  console.log("");
}

function summarise(results: CaseResult[], skipped: string | null) {
  const byMode = new Map<string, { pass: number; fail: number }>();
  for (const r of results) {
    const e = byMode.get(r.mode) ?? { pass: 0, fail: 0 };
    if (r.pass) e.pass++;
    else e.fail++;
    byMode.set(r.mode, e);
  }

  console.log("\x1b[1mCoverage by failure mode\x1b[0m");
  console.log("─".repeat(78));
  for (const [mode, e] of [...byMode.entries()].sort()) {
    const label = (MODE_LABEL[mode] ?? mode).padEnd(24);
    const state = e.fail ? `\x1b[31m${e.fail} failing\x1b[0m` : "\x1b[32mall passing\x1b[0m";
    console.log(`  ${label} ${String(e.pass + e.fail).padStart(3)} cases   ${state}`);
  }

  const failed = results.filter((r) => !r.pass).length;
  console.log("─".repeat(78));
  console.log(
    failed
      ? `\x1b[31m${failed} of ${results.length} cases failing\x1b[0m`
      : `\x1b[32mall ${results.length} cases passing\x1b[0m`,
  );
  if (skipped) console.log(`\x1b[2m${skipped}\x1b[0m`);
  console.log("");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
