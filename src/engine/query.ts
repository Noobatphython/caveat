// The query engine.
//
// This is the single source of truth for every number Caveat shows. The user interface
// calls these functions to draw the tables, and the WebMCP tool layer calls exactly the
// same functions to answer an agent. There is no separate agent path, so a human and an
// agent can never be told different things about the same figure.

import type { AppliedCaveat, Area, Figure, Measure, Ranking, RankedRow } from "../types.js";
import { catalogue, findArea, findBrma, findMeasure, nearbyAreaNames } from "./data.js";
import {
  comparisonCaveats,
  coverageThreshold,
  figureCaveats,
  lhaCaveats,
  rankingCaveats,
  blocking,
  fmt,
  pct,
} from "./caveats.js";
import { mintRef, record } from "./provenance.js";

export class QueryError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message);
    this.name = "QueryError";
  }
}

export function vintageIds(): string[] {
  return Object.keys(catalogue().homelessness.vintages);
}

export function latestVintage(): string {
  return vintageIds()[vintageIds().length - 1];
}

export function resolveArea(input: string): Area {
  const a = findArea(input);
  if (a) return a;
  const near = nearbyAreaNames(input);
  throw new QueryError(
    `No area called "${input}" in this dataset.`,
    near.length
      ? `Did you mean ${near.join(", ")}? Use list_areas to see the full list.`
      : `Use list_areas to see the 323 areas available, or pass an ONS area code such as E09000017.`,
  );
}

export function resolveMeasure(input: string): Measure {
  const m = findMeasure(input);
  if (m) return m;
  const names = catalogue().homelessness.measures.map((x) => x.id).join(", ");
  throw new QueryError(`No measure called "${input}".`, `Available measures: ${names}`);
}

export function resolveVintage(input: string | undefined): string {
  const ids = vintageIds();
  if (!input) return latestVintage();
  if (ids.includes(input)) return input;
  throw new QueryError(
    `No publication vintage "${input}".`,
    `Available vintages: ${ids.join(", ")}. These are reference years, each from a separate release.`,
  );
}

// ---------------------------------------------------------------------------
// Single figures
// ---------------------------------------------------------------------------

export function queryFigure(args: {
  area: string;
  measure: string;
  period?: string;
}): Figure {
  const area = resolveArea(args.area);
  const measure = resolveMeasure(args.measure);
  const period = resolveVintage(args.period);
  const c = catalogue();
  const vintage = c.homelessness.vintages[period];

  if (!(area.code in vintage.values)) {
    throw new QueryError(
      `${area.name} does not appear in the ${period} release.`,
      `Local authority boundaries changed between releases. ${area.name} is present in ` +
        `${vintageIds().filter((v) => area.code in c.homelessness.vintages[v].values).join(", ") ||
          "no release"}.`,
    );
  }

  const raw = vintage.values[area.code]?.[measure.id];
  const value = raw === undefined ? null : raw;
  const suppressed = value === null;

  const descriptor = { k: "figure", a: area.code, m: measure.id, p: period };
  const caveats = figureCaveats(area.code, area.name, period, suppressed);
  const ref = mintRef("f", descriptor);
  const cov = vintage.coverage[area.code] ?? null;
  record({
    ref,
    kind: "figure",
    label: `${measure.label}, ${area.name}, ${period}`,
    area: area.name,
    period,
    dataset: "homelessness",
    vouches: [value, cov === null ? null : Math.round(cov * 1000) / 10].filter(
      (v): v is number => v !== null,
    ),
    periods: [period, ...periodYears(period)],
    caveats,
  });
  return {
    ref,
    value,
    unit: c.homelessness.unit,
    label: measure.label,
    area: area.name,
    areaCode: area.code,
    period,
    dataset: "homelessness",
    suppressed,
    caveats,
  };
}

export function describeSeries(measureInput: string): {
  measure: Measure;
  unit: string;
  rounding: number;
  publisher: string;
  accreditation: string;
  licence: string;
  url: string;
  vintages: { id: string; reference_year: string; published: string; areas: number }[];
  standingCaveats: AppliedCaveat[];
} {
  const measure = resolveMeasure(measureInput);
  const c = catalogue();
  return {
    measure,
    unit: c.homelessness.unit,
    rounding: c.homelessness.rounding,
    publisher: c.homelessness.publisher,
    accreditation: c.homelessness.accreditation,
    licence: c.homelessness.licence,
    url: c.homelessness.url,
    vintages: vintageIds().map((id) => ({
      id,
      reference_year: c.homelessness.vintages[id].meta.reference_year,
      published: c.homelessness.vintages[id].meta.published,
      areas: Object.keys(c.homelessness.vintages[id].values).length,
    })),
    standingCaveats: c.caveats
      .filter((r) => r.dataset === "homelessness")
      .map((r) => ({
        id: r.id,
        severity: r.severity,
        title: r.title,
        detail: r.body,
        source: r.source,
      })),
  };
}

export function coverageFor(areaCode: string, period: string): number | null {
  return catalogue().homelessness.vintages[period]?.coverage[areaCode] ?? null;
}

// ---------------------------------------------------------------------------
// Rankings
// ---------------------------------------------------------------------------

export function rankAreas(args: {
  measure: string;
  period?: string;
  direction?: "highest" | "lowest";
  limit?: number;
  areaType?: "local-authority" | "region";
  adjustForCoverage?: boolean;
}): Ranking {
  const measure = resolveMeasure(args.measure);
  const period = resolveVintage(args.period);
  const direction = args.direction ?? "highest";
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 30);
  const areaType = args.areaType ?? "local-authority";
  const adjust = args.adjustForCoverage ?? false;
  const c = catalogue();
  const vintage = c.homelessness.vintages[period];
  const t = coverageThreshold();

  const pool: { area: Area; value: number; coverage: number | null }[] = [];
  for (const area of c.homelessness.areas) {
    if (area.type !== areaType) continue;
    const v = vintage.values[area.code]?.[measure.id];
    if (v === undefined) continue;
    const cov = vintage.coverage[area.code] ?? null;
    if (adjust && (cov === null || cov <= 0)) continue;
    pool.push({ area, value: adjust ? Math.round(v / (cov as number)) : v, coverage: cov });
  }

  pool.sort((a, b) => (direction === "highest" ? b.value - a.value : a.value - b.value));
  const top = pool.slice(0, limit);

  const rows: RankedRow[] = top.map((p, i) => ({
    rank: i + 1,
    area: p.area.name,
    areaCode: p.area.code,
    value: p.value,
    coverage: p.coverage,
    understated: !adjust && p.coverage !== null && p.coverage < t,
  }));

  // Areas below the threshold anywhere in the pool could displace a listed row, so the
  // count that matters is across the pool, not only across the rows shown.
  const lowInPool = pool.filter((p) => p.coverage !== null && p.coverage < t).length;
  const lowInRows = rows.filter((r) => r.understated).length;

  let reliability: Ranking["reliability"];
  let reason: string;
  if (adjust) {
    reliability = "qualified";
    reason =
      `Values are divided by each area's reported coverage to put them on a comparable ` +
      `basis. That adjustment assumes the unreported duties resemble the reported ones, ` +
      `which the publisher does not state. Sound enough to rank on, not sound enough to ` +
      `quote as a count.`;
  } else if (lowInRows > 0) {
    reliability = "unsound";
    reason =
      `${lowInRows} of the ${rows.length} listed areas report below ${pct(t)} of their duties, ` +
      `and ${lowInPool} areas in the wider pool do. Areas are placed here partly by how much ` +
      `they reported. Re-run with adjustForCoverage set to true, or restrict the ranking.`;
  } else if (lowInPool > 0) {
    reliability = "qualified";
    reason =
      `No listed area is below ${pct(t)} coverage, but ${lowInPool} areas in the wider pool ` +
      `are and could belong in this table once adjusted.`;
  } else {
    reliability = "sound";
    reason = `Every area in the pool reports at or above ${pct(t)} of its duties.`;
  }

  const descriptor = { k: "rank", m: measure.id, p: period, direction, limit, areaType, adjust };
  const ref = mintRef("r", descriptor);
  const caveats = rankingCaveats(lowInRows, rows.length);
  record({
    ref,
    kind: "ranking",
    label: `${direction === "highest" ? "Highest" : "Lowest"} ${limit} by ${measure.label}, ${period}`,
    area: "multiple",
    period,
    dataset: "homelessness",
    vouches: rows.flatMap((r) => [r.value, r.rank]),
    periods: [period, ...periodYears(period)],
    caveats,
  });
  return {
    ref,
    measure: measure.label,
    period,
    rows,
    reliability,
    reliabilityReason: reason,
    caveats,
    excludedCount: pool.length - rows.length,
  };
}

// ---------------------------------------------------------------------------
// Comparison across publication vintages
// ---------------------------------------------------------------------------

export interface Comparison {
  ref: string;
  refFrom: string;
  refTo: string;
  area: string;
  areaCode: string;
  measure: string;
  from: { period: string; value: number; coverage: number | null; published: string };
  to: { period: string; value: number; coverage: number | null; published: string };
  raw: { change: number; percent: number };
  coverageAdjusted: { change: number; percent: number } | null;
  /** true when the two bases disagree about whether the figure went up or down. */
  signFlips: boolean;
  comparable: boolean;
  caveats: AppliedCaveat[];
  verdict: string;
}

export function compareVintages(args: {
  area: string;
  measure: string;
  from?: string;
  to?: string;
}): Comparison {
  const ids = vintageIds();
  const from = resolveVintage(args.from ?? ids[0]);
  const to = resolveVintage(args.to ?? ids[ids.length - 1]);
  if (from === to) {
    throw new QueryError(
      `"${from}" is the same vintage twice.`,
      `Pass two different vintages. Available: ${ids.join(", ")}.`,
    );
  }

  const a = queryFigure({ area: args.area, measure: args.measure, period: from });
  const b = queryFigure({ area: args.area, measure: args.measure, period: to });

  if (a.value === null || b.value === null) {
    throw new QueryError(
      `${a.area} has a suppressed value for this measure in at least one of the two releases.`,
      `A suppressed cell is missing, not zero, so no change can be computed.`,
    );
  }

  const covFrom = coverageFor(a.areaCode, from);
  const covTo = coverageFor(b.areaCode, to);
  const c = catalogue();

  const rawChange = b.value - a.value;
  const rawPercent = a.value === 0 ? 0 : (rawChange / a.value) * 100;

  let adjusted: Comparison["coverageAdjusted"] = null;
  if (covFrom && covTo && covFrom > 0 && covTo > 0) {
    const aAdj = a.value / covFrom;
    const bAdj = b.value / covTo;
    adjusted = {
      change: Math.round(bAdj - aAdj),
      percent: aAdj === 0 ? 0 : ((bAdj - aAdj) / aAdj) * 100,
    };
  }

  const caveats = comparisonCaveats(a.area, from, to, covFrom, covTo);
  const comparable = blocking(caveats).length === 0;
  const signFlips =
    adjusted !== null && Math.sign(adjusted.percent) !== Math.sign(rawPercent) &&
    Math.abs(rawPercent) > 0.5 && Math.abs(adjusted.percent) > 0.5;

  let verdict: string;
  if (signFlips) {
    verdict =
      `Do not publish either number without saying which basis it is on. On the reported ` +
      `counts ${a.area} moved ${signed(rawPercent)}; once each year is put on the same ` +
      `reporting basis it moved ${signed(adjusted!.percent)}. The two bases disagree about ` +
      `the direction, so the raw figure would tell readers the opposite of what the ` +
      `adjusted figure says. A human has to choose the basis.`;
  } else if (!comparable) {
    verdict =
      `The reported counts are not on the same basis in these two releases. State the ` +
      `coverage shift alongside any change you publish, or publish on the adjusted basis ` +
      `and say so. A human has to choose.`;
  } else {
    verdict =
      `Reporting coverage is close enough between the two releases for the raw change to ` +
      `stand, subject to the advisory caveats below.`;
  }

  const cmpRef = mintRef("c", { k: "cmp", a: a.areaCode, m: measure(args.measure), from, to });
  record({
    ref: cmpRef,
    kind: "comparison",
    label: `Change in ${a.label} for ${a.area}, ${from} to ${to}`,
    area: a.area,
    period: `${from} to ${to}`,
    dataset: "homelessness",
    vouches: [
      a.value,
      b.value,
      rawChange,
      round1(rawPercent),
      Math.abs(round1(rawPercent)),
      ...(adjusted
        ? [adjusted.change, round1(adjusted.percent), Math.abs(round1(adjusted.percent))]
        : []),
      ...(covFrom !== null ? [Math.round(covFrom * 1000) / 10] : []),
      ...(covTo !== null ? [Math.round(covTo * 1000) / 10] : []),
    ],
    periods: [from, to, ...periodYears(from), ...periodYears(to)],
    caveats,
  });

  return {
    ref: cmpRef,
    refFrom: a.ref,
    refTo: b.ref,
    area: a.area,
    areaCode: a.areaCode,
    measure: a.label,
    from: {
      period: from,
      value: a.value,
      coverage: covFrom,
      published: c.homelessness.vintages[from].meta.published,
    },
    to: {
      period: to,
      value: b.value,
      coverage: covTo,
      published: c.homelessness.vintages[to].meta.published,
    },
    raw: { change: rawChange, percent: round1(rawPercent) },
    coverageAdjusted: adjusted
      ? { change: adjusted.change, percent: round1(adjusted.percent) }
      : null,
    signFlips,
    comparable,
    caveats,
    verdict,
  };
}

// ---------------------------------------------------------------------------
// Local Housing Allowance
// ---------------------------------------------------------------------------

export interface LhaResult {
  ref: string;
  brma: string;
  year: string;
  bedrooms: string;
  weekly: number;
  monthlyEquivalent: number;
  caveats: AppliedCaveat[];
}

export function lhaRate(args: { brma: string; year: string; bedrooms: string }): LhaResult {
  const c = catalogue();
  const area = findBrma(args.brma);
  if (!area) {
    throw new QueryError(
      `No Broad Rental Market Area called "${args.brma}".`,
      `BRMAs are rental market areas, not councils. Try a nearby town name, or use ` +
        `list_areas with dataset "lha".`,
    );
  }
  if (!c.lha.years.includes(args.year)) {
    throw new QueryError(
      `No Local Housing Allowance rate published for ${args.year}.`,
      `Years available: ${c.lha.years[0]} to ${c.lha.years[c.lha.years.length - 1]}.`,
    );
  }
  const weekly = c.lha.values[area.code]?.[args.year]?.[args.bedrooms];
  if (weekly === undefined) {
    throw new QueryError(
      `No rate for ${area.name}, ${args.year}, bedroom category ${args.bedrooms}.`,
      `Bedroom categories are 0 (shared accommodation) to 4.`,
    );
  }

  const prevYear = String(Number(args.year) - 1);
  const prev = c.lha.values[area.code]?.[prevYear]?.[args.bedrooms];
  const flat = prev !== undefined && Math.abs(prev - weekly) < 0.005;

  const descriptor = { k: "lha", a: area.code, y: args.year, b: args.bedrooms };
  const ref = mintRef("f", descriptor);
  const result: LhaResult = {
    ref,
    brma: area.name,
    year: args.year,
    bedrooms: args.bedrooms,
    weekly,
    monthlyEquivalent: Math.round((weekly * 52) / 12),
    caveats: prev === undefined ? [] : lhaCaveats(prevYear, args.year, flat),
  };
  record({
    ref,
    kind: "lha",
    label: `Local Housing Allowance, ${bedroomLabel(args.bedrooms)}, ${area.name}, ${args.year}`,
    area: area.name,
    period: args.year,
    dataset: "lha",
    vouches: [weekly, result.monthlyEquivalent],
    periods: [args.year],
    caveats: result.caveats,
  });
  return result;
}

function bedroomLabel(id: string): string {
  return (
    catalogue().lha.bedroom_categories.find((b) => b.id === id)?.label ?? `${id} bedrooms`
  );
}

// ---------------------------------------------------------------------------

export function listAreas(args: {
  dataset?: "homelessness" | "lha" | "temporary-accommodation";
  type?: string;
  contains?: string;
  limit?: number;
}): { total: number; shown: string[] } {
  const c = catalogue();
  const ds =
    args.dataset === "lha"
      ? c.lha.areas
      : args.dataset === "temporary-accommodation"
        ? (c.ta?.areas ?? [])
        : c.homelessness.areas;
  let pool = ds;
  if (args.type) pool = pool.filter((a) => a.type === args.type);
  if (args.contains) {
    const n = args.contains.toLowerCase();
    pool = pool.filter((a) => a.name.toLowerCase().includes(n));
  }
  const limit = Math.min(args.limit ?? 40, 60);
  return { total: pool.length, shown: pool.slice(0, limit).map((a) => a.name) };
}

/** Calendar years a reference year such as "2023-24" legitimately speaks about. */
export function periodYears(period: string): string[] {
  const m = /^(\d{4})-(\d{2})$/.exec(period);
  if (!m) return [];
  return [m[1], String(Number(m[1]) + 1)];
}

function measure(input: string): string {
  return resolveMeasure(input).id;
}

export function signed(p: number): string {
  return `${p >= 0 ? "+" : ""}${round1(p)}%`;
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export { fmt, pct };
