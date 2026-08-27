// Caveat evaluation.
//
// The rules in public/data/caveats.json are general statements the publisher makes about
// the series. This module turns them into applied caveats: the same statement with this
// area's actual numbers in it, so a caveat reads as a fact about the figure in front of
// you rather than as boilerplate.
//
// A blocking caveat is one that makes the figure unsafe to publish as stated. Blocking
// caveats travel with the figure into any finding that cites it, and a finding carrying
// one cannot be signed until a human decides how to handle it.

import type { AppliedCaveat, CaveatRule } from "../types.js";
import { catalogue } from "./data.js";

function rule(id: string): CaveatRule {
  const r = catalogue().caveats.find((c) => c.id === id);
  if (!r) throw new Error(`Unknown caveat rule: ${id}`);
  return r;
}

export function coverageThreshold(): number {
  return rule("coverage").threshold ?? 0.85;
}

export function roundingGrain(): number {
  return rule("rounding").grain ?? 10;
}

/** Caveats that attach to a single figure for one area in one vintage. */
export function figureCaveats(
  areaCode: string,
  areaName: string,
  vintageId: string,
  suppressed: boolean,
): AppliedCaveat[] {
  const out: AppliedCaveat[] = [];
  const c = catalogue();
  const vintage = c.homelessness.vintages[vintageId];
  const cov = vintage?.coverage[areaCode] ?? null;
  const t = coverageThreshold();

  if (cov !== null && cov < t) {
    const r = rule("coverage");
    const om = vintage.omissions[areaCode];
    const missing =
      om?.reported != null && om?.included != null ? om.reported - om.included : null;
    out.push({
      id: r.id,
      severity: "blocking",
      title: `${areaName} has reported coverage of ${pct(cov)} in ${vintageId}`,
      detail:
        `Coverage is the share of an authority's duties that reached the published ` +
        `statistics. Table F3 records that ${pct(cov)} of ${areaName}'s prevention and ` +
        `relief duties made it into the flow statistics for ${vintageId}` +
        (missing !== null ? `, leaving ${fmt(missing)} duties out of these counts` : "") +
        `. This figure is a count of what was reported, not of what happened, and it ` +
        `understates the true total.`,
      source: r.source,
    });
  }

  if (suppressed) {
    const r = rule("suppression");
    out.push({
      id: r.id,
      severity: "advisory",
      title: r.title,
      detail: `The source suppresses this cell for ${areaName}. It is missing, not zero.`,
      source: r.source,
    });
  }

  const routing = rule("routing");
  out.push({
    id: routing.id,
    severity: "advisory",
    title: routing.title,
    detail: routing.body,
    source: routing.source,
  });

  const rnd = rule("rounding");
  out.push({
    id: rnd.id,
    severity: "advisory",
    title: rnd.title,
    detail: rnd.body,
    source: rnd.source,
  });

  return out;
}

/** Caveats that attach to a ranking across areas. */
export function rankingCaveats(lowCoverageCount: number, total: number): AppliedCaveat[] {
  const r = rule("coverage");
  const out: AppliedCaveat[] = [];
  if (lowCoverageCount > 0) {
    out.push({
      id: r.id,
      severity: "blocking",
      title: `${lowCoverageCount} of the ${total} areas in this ranking report below ${pct(
        coverageThreshold(),
      )} of their duties`,
      detail:
        `A ranking by raw count places an authority according to how much it reported as ` +
        `much as according to what happened. Low-coverage authorities are pushed down the ` +
        `table. Rank these areas only after adjusting for coverage, or restrict the ranking ` +
        `to areas above the threshold.`,
      source: r.source,
    });
  }
  const rnd = rule("rounding");
  out.push({
    id: rnd.id,
    severity: "advisory",
    title: rnd.title,
    detail: `Adjacent ranks separated by fewer than ${roundingGrain()} households are inside the rounding.`,
    source: rnd.source,
  });
  return out;
}

/**
 * Caveats for a comparison between two publication vintages. This is where the
 * interesting refusal lives: when reporting coverage moved between the two releases,
 * the raw change conflates a change in homelessness with a change in reporting.
 */
export function comparisonCaveats(
  areaName: string,
  fromId: string,
  toId: string,
  covFrom: number | null,
  covTo: number | null,
): AppliedCaveat[] {
  const out: AppliedCaveat[] = [];
  const r = rule("coverage");

  if (covFrom !== null && covTo !== null) {
    const drift = Math.abs(covTo - covFrom);
    if (drift >= 0.02) {
      out.push({
        id: "coverage_drift",
        severity: "blocking",
        title: `${areaName}'s reporting coverage moved from ${pct(covFrom)} to ${pct(
          covTo,
        )} between these two releases`,
        detail:
          `The change in the raw counts is partly a change in how much ${areaName} reported, ` +
          `not only a change in how many households were owed a duty. A percentage change ` +
          `taken from the raw counts will be wrong by roughly the size of the coverage shift, ` +
          `and where the shift is large it can point the wrong way entirely. Decide whether ` +
          `to publish on the raw basis, stating the coverage shift, or on a coverage-adjusted ` +
          `basis, stating the adjustment.`,
        source: r.source,
      });
    }
  } else {
    out.push({
      id: "coverage_unknown",
      severity: "blocking",
      title: `Reporting coverage is not published for ${areaName} in both releases`,
      detail:
        `Without coverage for both ${fromId} and ${toId} there is no way to tell how much of ` +
        `the change is real. Do not publish a change for this area.`,
      source: r.source,
    });
  }

  const cats = rule("definitional_break");
  out.push({
    id: cats.id,
    severity: "advisory",
    title: cats.title,
    detail:
      cats.body +
      (cats.changes?.length
        ? ` Renamed: ${cats.changes.map((c) => `"${c.was}" to "${c.now}"`).join("; ")}.`
        : ""),
    source: cats.source,
  });

  const routing = rule("routing");
  out.push({
    id: routing.id,
    severity: "advisory",
    title: routing.title,
    detail:
      routing.body +
      ` The later reference year has had less time to complete, so its counts sit lower for ` +
      `that reason alone.`,
    source: routing.source,
  });

  return out;
}

export function lhaCaveats(fromYear: string, toYear: string, flat: boolean): AppliedCaveat[] {
  const r = rule("lha_freeze");
  const out: AppliedCaveat[] = [];
  out.push({
    id: r.id,
    severity: flat ? "blocking" : "advisory",
    title: flat
      ? `The rate did not move between ${fromYear} and ${toYear}, which indicates a freeze`
      : r.title,
    detail: flat
      ? `An unchanged cash rate between ${fromYear} and ${toYear} means the rate was frozen, ` +
        `not that local rents held steady. Do not read a flat Local Housing Allowance rate as ` +
        `evidence about the rental market.`
      : r.body,
    source: r.source,
  });
  return out;
}

export function blocking(caveats: AppliedCaveat[]): AppliedCaveat[] {
  return caveats.filter((c) => c.severity === "blocking");
}

export function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

export function fmt(v: number): string {
  return v.toLocaleString("en-GB");
}
