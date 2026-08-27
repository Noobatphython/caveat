// Eval harness.
//
// Runs the tool layer with no browser present. The tools are defined apart from their
// registration precisely so this is possible: the same execute functions an agent calls
// in the page are called here from Node.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { setCatalogue } from "../src/engine/data.js";
import { clearLedger } from "../src/engine/provenance.js";
import { resetFindings } from "../src/engine/findings.js";
import { clearAudit } from "../src/engine/audit.js";
import { TOOLS, describeError, isRefusal, setNavigator, toolByName } from "../src/webmcp/tools.js";

// Resolved from the working directory so the suite runs the same whether it is executed
// from source or from the bundle scripts/evals.mjs produces.
const dataDir = process.env.CAVEAT_DATA_DIR ?? join(process.cwd(), "public", "data");

function readJson(name: string) {
  return JSON.parse(readFileSync(join(dataDir, name), "utf8"));
}

export function loadFixtures(): void {
  setCatalogue(
    readJson("homelessness.json"),
    readJson("lha.json"),
    readJson("caveats.json"),
    readJson("ta.json"),
  );
  setNavigator({
    openView: (v) => `Opened the ${v} view.`,
    focusArea: (a) => `Focused ${a}.`,
  });
}

export function resetState(): void {
  clearLedger();
  resetFindings();
  clearAudit();
}

export interface CallResult {
  text: string;
  refused: boolean;
  ms: number;
}

/** Call a tool the way the page's wrapper does, including its refusal handling. */
export async function call(
  name: string,
  args: Record<string, unknown> = {},
): Promise<CallResult> {
  const spec = toolByName(name);
  if (!spec) throw new Error(`No tool called ${name}`);
  const started = performance.now();
  try {
    const out = await spec.run(args, new AbortController().signal);
    return {
      text: out.content.map((c) => c.text).join("\n"),
      refused: false,
      ms: performance.now() - started,
    };
  } catch (err) {
    return {
      text: `REFUSED: ${describeError(err)}`,
      refused: isRefusal(err),
      ms: performance.now() - started,
    };
  }
}

/** Pull the first ref out of a tool result, the way an agent would. */
export function refFrom(text: string): string {
  const m = /\bref\s+([frc]-[a-z0-9]+)/i.exec(text);
  if (!m) throw new Error(`No ref found in:\n${text}`);
  return m[1];
}

export function allRefs(text: string): string[] {
  return [...text.matchAll(/\b([frc]-[a-z0-9]{7})\b/g)].map((m) => m[1]);
}

// --------------------------------------------------------------------- cases

export type FailureMode =
  | "wrong-arguments"
  | "output-format"
  | "runtime-errors"
  | "sequencing"
  | "tool-selection"
  | "invariant";

export interface Case {
  id: string;
  mode: FailureMode;
  what: string;
  run(): Promise<void>;
}

export interface CaseResult {
  id: string;
  mode: FailureMode;
  what: string;
  pass: boolean;
  detail?: string;
  ms: number;
}

export class AssertionFailed extends Error {}

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AssertionFailed(message);
}

export function assertIncludes(haystack: string, needle: string, label = ""): void {
  if (!haystack.toLowerCase().includes(needle.toLowerCase())) {
    throw new AssertionFailed(
      `${label || "output"} does not contain "${needle}". Got:\n${truncate(haystack)}`,
    );
  }
}

export function assertExcludes(haystack: string, needle: string, label = ""): void {
  if (haystack.toLowerCase().includes(needle.toLowerCase())) {
    throw new AssertionFailed(`${label || "output"} unexpectedly contains "${needle}".`);
  }
}

export function truncate(s: string, n = 400): string {
  return s.length <= n ? s : `${s.slice(0, n)}...`;
}

export async function runCases(cases: Case[]): Promise<CaseResult[]> {
  const out: CaseResult[] = [];
  for (const c of cases) {
    resetState();
    const started = performance.now();
    try {
      await c.run();
      out.push({ id: c.id, mode: c.mode, what: c.what, pass: true, ms: performance.now() - started });
    } catch (err) {
      out.push({
        id: c.id,
        mode: c.mode,
        what: c.what,
        pass: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: performance.now() - started,
      });
    }
  }
  return out;
}

export { TOOLS };
