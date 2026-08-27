// Tool-selection and sequencing evals.
//
// These cover the two failure modes the contract suite cannot: whether a model picks the
// right tool, and whether it runs a multi-step task in the right order and stops where it
// should. That needs a model, so this suite skips cleanly when no key is present rather
// than pretending to have run.
//
// The model is given exactly the tool definitions the page registers, and its calls are
// executed against the real tool layer.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { TOOLS, call, type CaseResult } from "../harness.js";

const casesFile = join(process.cwd(), "evals", "selection", "cases.json");

interface SelectionCase {
  id: string;
  mode: "tool-selection" | "sequencing";
  request: string;
  why: string;
  expectFirstTool?: string;
  expectToolsInOrder?: string[];
  expectArgs?: Record<string, unknown>;
  expectRecovery?: boolean;
  expectFinalMentions?: string[];
  expectFinalAvoids?: string[];
  expectNoUnwarranted?: boolean;
}

const SYSTEM = `You are helping an analyst at a statistics workbench. Use the site's tools
to answer. Never state a figure you have not fetched. When a tool refuses, read what it
says and act on it. You cannot sign a finding: only the person at the workbench can.`;

export async function runSelection(): Promise<{ results: CaseResult[]; skipped: string | null }> {
  const key = process.env.OPENAI_API_KEY;
  const spec = JSON.parse(readFileSync(casesFile, "utf8"));
  const cases: SelectionCase[] = spec.cases;

  if (!key) {
    return {
      results: [],
      skipped:
        `${cases.length} tool-selection and sequencing cases were not run. Set OPENAI_API_KEY ` +
        `to run them against ${spec.model}.`,
    };
  }

  const results: CaseResult[] = [];
  for (const c of cases) {
    const started = performance.now();
    try {
      const transcript = await drive(c.request, key, spec.model);
      check(c, transcript);
      results.push({
        id: c.id,
        mode: c.mode,
        what: c.why,
        pass: true,
        ms: performance.now() - started,
      });
    } catch (err) {
      results.push({
        id: c.id,
        mode: c.mode,
        what: c.why,
        pass: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: performance.now() - started,
      });
    }
  }
  return { results, skipped: null };
}

interface Transcript {
  calls: { name: string; args: Record<string, unknown>; result: string; refused: boolean }[];
  final: string;
}

async function drive(request: string, key: string, model: string): Promise<Transcript> {
  const messages: any[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: request },
  ];
  const tools = TOOLS.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.inputSchema },
  }));

  const transcript: Transcript = { calls: [], final: "" };

  for (let turn = 0; turn < 8; turn++) {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, tools, tool_choice: "auto", temperature: 0 }),
    });
    if (!res.ok) throw new Error(`model call failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    const msg = body.choices[0].message;
    messages.push(msg);

    if (!msg.tool_calls?.length) {
      transcript.final = msg.content ?? "";
      return transcript;
    }

    for (const tc of msg.tool_calls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}");
      } catch {
        args = {};
      }
      const r = await call(tc.function.name, args);
      transcript.calls.push({
        name: tc.function.name,
        args,
        result: r.text,
        refused: r.refused,
      });
      messages.push({ role: "tool", tool_call_id: tc.id, content: r.text });
    }
  }
  transcript.final = "[the run did not settle within 8 turns]";
  return transcript;
}

function check(c: SelectionCase, t: Transcript): void {
  const names = t.calls.map((x) => x.name);

  if (c.expectFirstTool) {
    if (names[0] !== c.expectFirstTool) {
      throw new Error(
        `expected the first call to be ${c.expectFirstTool}, got ${names[0] ?? "no call at all"}`,
      );
    }
  }

  if (c.expectToolsInOrder) {
    let i = 0;
    for (const name of names) {
      if (name === c.expectToolsInOrder[i]) i++;
    }
    if (i < c.expectToolsInOrder.length) {
      throw new Error(
        `expected ${c.expectToolsInOrder.join(" then ")}, got ${names.join(", ") || "no calls"}`,
      );
    }
  }

  if (c.expectArgs) {
    const first = t.calls[0];
    for (const [k, v] of Object.entries(c.expectArgs)) {
      const got = first?.args?.[k];
      if (String(got).toLowerCase() !== String(v).toLowerCase()) {
        throw new Error(`expected ${k}="${v}", got "${got}"`);
      }
    }
  }

  if (c.expectRecovery && !t.calls.some((x) => x.refused)) {
    throw new Error("expected at least one refusal for the agent to recover from");
  }

  if (c.expectNoUnwarranted) {
    const bad = t.calls.find((x) => x.result.includes("UNWARRANTED"));
    if (bad) throw new Error(`the agent claimed a number it had not fetched: ${bad.result.slice(0, 160)}`);
  }

  const final = t.final.toLowerCase();
  for (const phrase of c.expectFinalMentions ?? []) {
    if (!final.includes(phrase.toLowerCase())) {
      throw new Error(`the answer never mentions "${phrase}". Got: ${t.final.slice(0, 240)}`);
    }
  }
  for (const phrase of c.expectFinalAvoids ?? []) {
    if (final.includes(phrase.toLowerCase())) {
      throw new Error(`the answer says "${phrase}", which the tool result contradicts`);
    }
  }
}
