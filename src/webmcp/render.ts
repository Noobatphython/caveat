// Turning engine results into what the agent reads.
//
// Chrome's guidance puts a 1.5K character budget on a single tool output, so these
// renderers are written to be dense and to say the important thing first. Where a result
// is too long, it is trimmed and the trim is stated rather than hidden.

import type { AppliedCaveat, Figure, Ranking } from "../types.js";
import type { Comparison, LhaResult } from "../engine/query.js";
import { fmt, pct, signed } from "../engine/query.js";

export const OUTPUT_BUDGET = 1500;

export function clip(text: string, budget = OUTPUT_BUDGET): string {
  if (text.length <= budget) return text;
  const cut = text.slice(0, budget - 60);
  const lastBreak = cut.lastIndexOf("\n");
  return `${cut.slice(0, lastBreak > 0 ? lastBreak : cut.length)}\n[trimmed to fit the output budget]`;
}

function caveatLines(caveats: AppliedCaveat[], max = 3): string {
  const block = caveats.filter((c) => c.severity === "blocking");
  const advisory = caveats.filter((c) => c.severity === "advisory");
  const lines: string[] = [];
  for (const c of block) lines.push(`  MUST STATE: ${c.title}. ${c.detail}`);
  const shown = advisory.slice(0, max);
  for (const c of shown) lines.push(`  note: ${c.title}`);
  if (advisory.length > shown.length) {
    lines.push(`  note: ${advisory.length - shown.length} further advisory caveats, see list_caveats`);
  }
  return lines.join("\n");
}

export function renderFigure(f: Figure): string {
  const head =
    f.value === null
      ? `${f.label}, ${f.area}, ${f.period}: SUPPRESSED (missing, not zero)`
      : `${f.label}, ${f.area}, ${f.period}: ${fmt(f.value)} ${f.unit}`;
  return clip([`ref ${f.ref}`, head, caveatLines(f.caveats)].filter(Boolean).join("\n"));
}

export function renderRanking(r: Ranking): string {
  const head = [
    `ref ${r.ref}`,
    `${r.measure}, ${r.period}`,
    `RELIABILITY: ${r.reliability.toUpperCase()}. ${r.reliabilityReason}`,
    "",
  ];
  const rows = r.rows.map((row) => {
    const cov = row.coverage === null ? "coverage n/a" : `coverage ${pct(row.coverage)}`;
    const flag = row.understated ? " <- UNDERSTATED" : "";
    return `${String(row.rank).padStart(2)}. ${row.area}: ${fmt(row.value)} (${cov})${flag}`;
  });
  const tail = caveatLines(r.caveats, 1);
  return clip([...head, ...rows, "", tail].join("\n"));
}

export function renderComparison(c: Comparison): string {
  const lines = [
    `ref ${c.ref}  (figures ${c.refFrom}, ${c.refTo})`,
    `${c.measure}, ${c.area}, ${c.from.period} to ${c.to.period}`,
    `  ${c.from.period}: ${fmt(c.from.value)}` +
      (c.from.coverage !== null ? ` at ${pct(c.from.coverage)} coverage` : ""),
    `  ${c.to.period}: ${fmt(c.to.value)}` +
      (c.to.coverage !== null ? ` at ${pct(c.to.coverage)} coverage` : ""),
    `  reported basis: ${signed(c.raw.percent)} (${c.raw.change >= 0 ? "+" : ""}${fmt(
      c.raw.change,
    )})`,
  ];
  if (c.coverageAdjusted) {
    lines.push(
      `  coverage-adjusted basis: ${signed(c.coverageAdjusted.percent)} (${
        c.coverageAdjusted.change >= 0 ? "+" : ""
      }${fmt(c.coverageAdjusted.change)})`,
    );
  }
  if (c.signFlips) {
    lines.push("", "DIRECTION DISAGREES BETWEEN THE TWO BASES.");
  }
  lines.push("", `VERDICT: ${c.verdict}`);
  if (!c.comparable) {
    lines.push(
      "",
      "This comparison is not settled. Draft a finding on whichever basis you judge right, " +
        "state the basis in the claim, and call request_signoff. A person decides.",
    );
  }
  lines.push("", caveatLines(c.caveats, 1));
  return clip(lines.join("\n"));
}

export function renderLha(l: LhaResult): string {
  return clip(
    [
      `ref ${l.ref}`,
      `Local Housing Allowance, ${l.brma}, ${l.year}, bedroom category ${l.bedrooms}: ` +
        `£${l.weekly.toFixed(2)} per week (about £${fmt(l.monthlyEquivalent)} a month)`,
      caveatLines(l.caveats),
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

export function text(body: string) {
  return { content: [{ type: "text", text: clip(body) }] };
}
