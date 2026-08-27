// Temporary accommodation, the current quarterly release.
//
// A second series with a different trap. The flows tables mislead through coverage: some
// authorities report less than others. This one misleads through the denominator. The
// publisher gives both a count and a rate per thousand households in the area, and a
// ranking by the count is close to a ranking by how many households an authority contains.
//
// Birmingham is second in England by the number of households in temporary accommodation
// and thirty-second by the rate. Both facts are true. Only one of them is about
// Birmingham's housing situation.

import type { AppliedCaveat, Area, Figure, RankedRow, Ranking } from "../types.js";
import { catalogue, normalise } from "./data.js";
import { mintRef, record } from "./provenance.js";
import { QueryError } from "./query.js";

export interface TaMeasure {
  id: string;
  label: string;
  short: string;
  definition: string;
  /** The count measure this one is a rate of, when it is a rate. */
  rate_of: string | null;
  /** The rate measure that exists for this count, when one does. */
  rate: string | null;
}

export interface TaDataset {
  id: "temporary-accommodation";
  title: string;
  publisher: string;
  licence: string;
  url: string;
  accreditation: string;
  unit: string;
  rounding: number;
  geography: string;
  period: {
    id: string;
    reference_period: string;
    published: string;
    release: string;
    source_url: string;
    govuk_content_path: string;
  };
  areas: Area[];
  measures: TaMeasure[];
  values: Record<string, Record<string, number>>;
}

export function ta(): TaDataset {
  const d = catalogue().ta;
  if (!d) {
    throw new QueryError(
      "The temporary accommodation series is not loaded.",
      "Use dataset \"homelessness\" or \"lha\".",
    );
  }
  return d;
}

export function taMeasure(input: string): TaMeasure {
  const d = ta();
  const raw = input.trim();
  const exact = d.measures.find((m) => m.id === raw);
  if (exact) return exact;
  const n = normalise(raw);
  const byLabel = d.measures.find(
    (m) => normalise(m.label) === n || normalise(m.short) === n,
  );
  if (byLabel) return byLabel;
  const hits = d.measures.filter((m) => normalise(m.label).includes(n));
  if (hits.length === 1) return hits[0];
  throw new QueryError(
    `No measure called "${input}" in the temporary accommodation series.`,
    `Available: ${d.measures.map((m) => m.id).join(", ")}`,
  );
}

export function taArea(input: string): Area {
  const d = ta();
  const raw = input.trim();
  const byCode = d.areas.find((a) => a.code === raw);
  if (byCode) return byCode;
  const n = normalise(raw);
  const byName = d.areas.find((a) => normalise(a.name) === n);
  if (byName) return byName;
  const near = d.areas.filter((a) => normalise(a.name).includes(n.split(" ")[0] ?? ""));
  throw new QueryError(
    `No area called "${input}" in the temporary accommodation series.`,
    near.length
      ? `Did you mean ${near.slice(0, 5).map((a) => a.name).join(", ")}?`
      : `Use list_areas with dataset "temporary-accommodation".`,
  );
}

function currencyCaveat(): AppliedCaveat {
  const r = catalogue().caveats.find((c) => c.id === "currency");
  const d = ta();
  return {
    id: "currency",
    severity: "advisory",
    title: `Published ${d.period.published}, covering ${d.period.reference_period}`,
    detail:
      (r?.body ??
        "Statistical releases are revised and superseded.") +
      ` This workbench holds the ${d.period.release} release.`,
    source: r?.source ?? "gov.uk homelessness statistics collection",
  };
}

/** A count that has a published rate carries the denominator caveat. */
function denominatorCaveat(measure: TaMeasure, detail: string): AppliedCaveat {
  const r = catalogue().caveats.find((c) => c.id === "denominator");
  return {
    id: "denominator",
    severity: "blocking",
    title: `${measure.label} is a count, and the publisher also gives a rate`,
    detail,
    source: r?.source ?? "Table TA1",
  };
}

// ---------------------------------------------------------------------------

export function taFigure(args: { area: string; measure: string }): Figure {
  const d = ta();
  const area = taArea(args.area);
  const measure = taMeasure(args.measure);
  const raw = d.values[area.code]?.[measure.id];
  const value = raw === undefined ? null : raw;

  const caveats: AppliedCaveat[] = [];

  if (measure.rate) {
    const rateMeasure = d.measures.find((m) => m.id === measure.rate)!;
    const rateValue = d.values[area.code]?.[measure.rate];
    const households = d.values[area.code]?.households_in_area;
    caveats.push(
      denominatorCaveat(
        measure,
        `${area.name} has about ${households ? `${Math.round(households).toLocaleString("en-GB")},000` : "an unstated number of"} ` +
          `households in the area. The publisher's ${rateMeasure.label.toLowerCase()} for ` +
          `${area.name} is ${rateValue ?? "not published"}. Quote the count only alongside the ` +
          `rate, and never rank authorities on the count alone.`,
      ),
    );
  }

  if (value === null) {
    caveats.push({
      id: "suppression",
      severity: "advisory",
      title: "This cell is suppressed or not applicable",
      detail: `The source marks this cell for ${area.name} rather than giving a number. It is missing, not zero.`,
      source: "Table TA1 shorthand markers",
    });
  }

  caveats.push({
    id: "rounding",
    severity: "advisory",
    title: "Counts are rounded to the nearest ten households",
    detail:
      "Differences smaller than ten households carry no meaning. Rates are the publisher's " +
      "own and are computed before rounding.",
    source: "Table TA1 notes",
  });
  caveats.push(currencyCaveat());

  const ref = mintRef("f", { k: "ta", a: area.code, m: measure.id, p: d.period.id });
  record({
    ref,
    kind: "figure",
    label: `${measure.label}, ${area.name}, ${d.period.reference_period}`,
    area: area.name,
    period: d.period.id,
    dataset: "temporary-accommodation",
    vouches: value === null ? [] : [value],
    periods: [d.period.id, "2026"],
    caveats,
  });

  return {
    ref,
    value,
    unit: measure.rate_of ? "per thousand households" : d.unit,
    label: measure.label,
    area: area.name,
    areaCode: area.code,
    period: d.period.reference_period,
    dataset: "temporary-accommodation",
    suppressed: value === null,
    caveats,
  };
}

export function taRank(args: {
  measure: string;
  direction?: "highest" | "lowest";
  limit?: number;
  areaType?: "local-authority" | "region";
}): Ranking {
  const d = ta();
  const measure = taMeasure(args.measure);
  const direction = args.direction ?? "highest";
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 30);
  const areaType = args.areaType ?? "local-authority";

  const pool: { area: Area; value: number; rate: number | null }[] = [];
  for (const area of d.areas) {
    if (area.type !== areaType) continue;
    const v = d.values[area.code]?.[measure.id];
    if (v === undefined) continue;
    pool.push({
      area,
      value: v,
      rate: measure.rate ? d.values[area.code]?.[measure.rate] ?? null : null,
    });
  }

  const sorted = [...pool].sort((a, b) =>
    direction === "highest" ? b.value - a.value : a.value - b.value,
  );
  const top = sorted.slice(0, limit);

  const rows: RankedRow[] = top.map((p, i) => ({
    rank: i + 1,
    area: p.area.name,
    areaCode: p.area.code,
    value: p.value,
    coverage: null,
    understated: false,
  }));

  const caveats: AppliedCaveat[] = [];
  let reliability: Ranking["reliability"] = "sound";
  let reason = "This measure has no published rate, so the count is the only basis available.";

  if (measure.rate_of) {
    reliability = "sound";
    reason =
      "This is the publisher's own rate, so authorities of different sizes are already on a " +
      "comparable footing.";
  } else if (measure.rate) {
    // Compute how far the two bases actually disagree, for this exact ranking, rather
    // than asserting in general that they might.
    const byRate = [...pool]
      .filter((p) => p.rate !== null)
      .sort((a, b) => (direction === "highest" ? b.rate! - a.rate! : a.rate! - b.rate!));
    const rateRank = new Map(byRate.map((p, i) => [p.area.code, i + 1]));
    const displaced = rows.filter((r) => (rateRank.get(r.areaCode) ?? Infinity) > limit);

    reliability = displaced.length ? "unsound" : "qualified";
    reason = displaced.length
      ? `${displaced.length} of these ${rows.length} areas fall outside the top ${limit} once ` +
        `ranked on the publisher's rate: ` +
        displaced
          .map((r) => `${r.area} is ${r.rank} by count and ${rateRank.get(r.areaCode)} by rate`)
          .join("; ") +
        `. This table ranks authorities partly by how many households they contain. Rank on ` +
        `${measure.rate} instead.`
      : `The same areas appear in the top ${limit} on the publisher's rate, so this ranking ` +
        `happens to hold. It is still a count, and quoting it without the rate invites the ` +
        `reader to compare authorities of very different sizes.`;

    caveats.push(
      denominatorCaveat(
        measure,
        reason +
          ` The rate for each of these areas is published as ${measure.rate}.`,
      ),
    );
  }

  caveats.push(currencyCaveat());

  const ref = mintRef("r", {
    k: "tarank",
    m: measure.id,
    direction,
    limit,
    areaType,
    p: d.period.id,
  });
  record({
    ref,
    kind: "ranking",
    label: `${direction === "highest" ? "Highest" : "Lowest"} ${limit} by ${measure.label}, ${d.period.reference_period}`,
    area: "multiple",
    period: d.period.id,
    dataset: "temporary-accommodation",
    vouches: rows.flatMap((r) => [r.value, r.rank]),
    periods: [d.period.id, "2026"],
    caveats,
  });

  return {
    ref,
    measure: measure.label,
    period: d.period.reference_period,
    rows,
    reliability,
    reliabilityReason: reason,
    caveats,
    excludedCount: pool.length - rows.length,
  };
}

/** The rate that belongs beside a count, for the renderer. */
export function taRateFor(areaCode: string, measureId: string): number | null {
  const d = ta();
  const m = d.measures.find((x) => x.id === measureId);
  if (!m?.rate) return null;
  return d.values[areaCode]?.[m.rate] ?? null;
}
