// The views. Each one draws itself from the engine, using the same functions the tool
// layer calls, so what is on screen and what an agent is told cannot drift apart.

import type { AppliedCaveat, Ranking } from "../types.js";
import { catalogue } from "../engine/data.js";
import {
  compareVintages,
  coverageFor,
  latestVintage,
  lhaRate,
  queryFigure,
  rankAreas,
  signed,
  vintageIds,
  fmt,
  pct,
  QueryError,
  type Comparison,
} from "../engine/query.js";
import { auditTotals, estimateTokens } from "../engine/audit.js";
import { allFindings } from "../engine/findings.js";
import { h, refChip } from "./dom.js";

export interface ViewState {
  view: string;
  area: string;
  measure: string;
  period: string;
  rankDirection: "highest" | "lowest";
  rankLimit: number;
  rankAdjust: boolean;
  compareFrom: string;
  compareTo: string;
  brma: string;
  lhaYear: string;
  lhaBeds: string;
}

export const state: ViewState = {
  view: "overview",
  area: "Hillingdon",
  measure: "total_owed_duty",
  period: "2023-24",
  rankDirection: "highest",
  rankLimit: 10,
  rankAdjust: false,
  compareFrom: "2022-23",
  compareTo: "2023-24",
  brma: "Ashford",
  lhaYear: "2024",
  lhaBeds: "2",
};

// ---------------------------------------------------------------- fragments

function caveatBlock(c: AppliedCaveat): HTMLElement {
  return h(
    "div",
    { class: `caveat${c.severity === "blocking" ? " blocking" : ""}` },
    h("p", { class: "ct" }, c.severity === "blocking" ? `Must state: ${c.title}` : c.title),
    h("p", { class: "cb" }, c.detail),
    h("p", { class: "cs" }, `source: ${c.source}`),
  );
}

function caveatList(caveats: AppliedCaveat[]): HTMLElement {
  const blocking = caveats.filter((c) => c.severity === "blocking");
  const advisory = caveats.filter((c) => c.severity === "advisory");
  return h(
    "div",
    {},
    ...blocking.map(caveatBlock),
    advisory.length
      ? h(
          "details",
          { style: "margin-top:10px" },
          h(
            "summary",
            { style: "cursor:pointer;color:var(--muted);font-size:13px" },
            `${advisory.length} advisory caveat${advisory.length > 1 ? "s" : ""}`,
          ),
          ...advisory.map(caveatBlock),
        )
      : null,
  );
}

function field(label: string, control: HTMLElement): HTMLElement {
  return h("div", { class: "field" }, h("label", {}, label), control);
}

function select(
  value: string,
  options: { value: string; label: string }[],
  onchange: (v: string) => void,
): HTMLSelectElement {
  const el = h(
    "select",
    { onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) },
    ...options.map((o) => h("option", { value: o.value, selected: o.value === value }, o.label)),
  );
  return el;
}

function areaOptions(type = "local-authority") {
  return catalogue()
    .homelessness.areas.filter((a) => a.type === type || a.type === "country" || a.type === "region")
    .map((a) => ({ value: a.name, label: `${a.name}${a.type !== "local-authority" ? ` (${a.type})` : ""}` }));
}

function measureOptions() {
  return catalogue().homelessness.measures.map((m) => ({ value: m.id, label: m.label }));
}

function vintageOptions() {
  return vintageIds().map((v) => ({ value: v, label: v }));
}

function errorCard(err: unknown): HTMLElement {
  const q = err as QueryError;
  return h(
    "div",
    { class: "caveat blocking" },
    h("p", { class: "ct" }, q?.message ?? String(err)),
    q?.hint ? h("p", { class: "cb" }, q.hint) : null,
  );
}

// ----------------------------------------------------------------- overview

export function renderOverview(rerender: () => void): HTMLElement {
  const c = catalogue();
  const latest = latestVintage();
  const v = c.homelessness.vintages[latest];
  const covs = Object.values(v.coverage).filter((x): x is number => x !== null);
  const low = covs.filter((x) => x < 0.85).length;
  const worst = Object.entries(v.coverage)
    .filter(([, x]) => x !== null)
    .sort((a, b) => (a[1] as number) - (b[1] as number))[0];
  const worstName = c.areaByCode.get(worst[0])?.name ?? worst[0];
  const totals = auditTotals();

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "A workbench for figures that have to be right"),
    h(
      "p",
      { class: "view-dek" },
      "Caveat holds two published UK statistical series and exposes them to an agent as " +
        "tools rather than as a page to read. Every figure a tool returns arrives with the " +
        "caveats the publisher attached to it, and no claim leaves the workbench until a " +
        "person signs it.",
    ),

    h(
      "div",
      { class: "grid3" },
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Areas covered"),
        h("span", { class: "val" }, String(c.homelessness.areas.length)),
        h("span", { class: "sub" }, "local authorities, regions and England"),
      ),
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Lowest reported coverage"),
        h("span", { class: "val" }, pct(worst[1] as number)),
        h("span", { class: "sub" }, `${worstName}, ${latest}`),
      ),
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Areas below the threshold"),
        h("span", { class: "val" }, String(low)),
        h("span", { class: "sub" }, `of ${covs.length} reporting under 85%`),
      ),
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Agent tool calls"),
        h("span", { class: "val" }, String(totals.calls)),
        h("span", { class: "sub" }, `${totals.refused} refused, ${estimateTokens(totals.chars)} tokens returned`),
      ),
    ),

    h("h3", { class: "sec" }, "Why this needs a tool layer and not a page"),
    h(
      "div",
      { class: "card" },
      h(
        "div",
        { class: "bd" },
        h(
          "p",
          { style: "margin-top:0" },
          "The homelessness release publishes, for every local authority, the share of its " +
            "prevention and relief duties that actually made it into the statistics. That share " +
            `runs from ${pct(worst[1] as number)} to 100%. An agent reading the table off the ` +
            "page sees the counts and not the coverage, so it ranks authorities by how much " +
            "they reported as much as by what happened, and it compares one year to the next " +
            "across a change in reporting without noticing.",
        ),
        h(
          "p",
          { style: "margin-bottom:0" },
          "Here the coverage is not a footnote. It is carried inside the tool result, it " +
            "changes what the ranking tool says about itself, and where it moves between two " +
            "releases the comparison tool stops and asks a person which basis to publish on.",
        ),
      ),
    ),

    h("h3", { class: "sec" }, "Try it"),
    h(
      "div",
      { class: "grid2" },
      exampleCard(
        "The sign flips",
        hillingdonLine(),
        "Open the comparison",
        () => {
          state.view = "compare";
          state.area = "Hillingdon";
          rerender();
        },
      ),
      exampleCard(
        "The ranking that is not sound",
        "Rank local authorities by households owed a duty and the tool tells you the ranking " +
          "is unsound, and why, before you quote it.",
        "Open the ranking",
        () => {
          state.view = "ranking";
          state.rankAdjust = false;
          rerender();
        },
      ),
    ),
  );
}

/** Written from the figures rather than typed out, so the copy cannot drift from them. */
function hillingdonLine(): string {
  try {
    const c = compareVintages({ area: "Hillingdon", measure: "total_owed_duty" });
    if (!c.coverageAdjusted) return "Hillingdon's two reporting bases disagree.";
    return (
      `Hillingdon reads as ${signed(c.raw.percent)} on the reported counts and ` +
      `${signed(c.coverageAdjusted.percent)} once both years are put on the same reporting ` +
      `basis. Its coverage moved from ${pct(c.from.coverage!)} to ${pct(c.to.coverage!)}.`
    );
  } catch {
    return "Two reporting bases can disagree about the direction of travel.";
  }
}

function exampleCard(title: string, body: string, cta: string, onClick: () => void): HTMLElement {
  return h(
    "div",
    { class: "card" },
    h("div", { class: "hd" }, h("h4", {}, title)),
    h(
      "div",
      { class: "bd" },
      h("p", { style: "margin-top:0;color:var(--muted)" }, body),
      h("button", { class: "primary", onclick: onClick }, cta),
    ),
  );
}

// -------------------------------------------------------------------- areas

export function renderAreas(rerender: () => void): HTMLElement {
  let body: HTMLElement;
  try {
    const f = queryFigure({ area: state.area, measure: state.measure, period: state.period });
    const cov = coverageFor(f.areaCode, f.period);
    body = h(
      "div",
      {},
      h(
        "div",
        { class: "card" },
        h(
          "div",
          { class: "hd" },
          h("h4", {}, `${f.label}, ${f.area}, ${f.period}`),
          refChip(f.ref),
        ),
        h(
          "div",
          { class: "bd" },
          h(
            "div",
            { style: "display:flex;gap:34px;flex-wrap:wrap;align-items:baseline" },
            h(
              "div",
              {},
              h("span", { class: "lab", style: "font-family:var(--mono);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);display:block" }, "Value"),
              h(
                "span",
                { style: "font-size:38px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.03em" },
                f.value === null ? "suppressed" : fmt(f.value),
              ),
              h("span", { style: "color:var(--muted);margin-left:8px" }, f.value === null ? "" : f.unit),
            ),
            h(
              "div",
              {},
              h("span", { style: "font-family:var(--mono);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);display:block" }, "Reported coverage"),
              h(
                "span",
                {
                  style: `font-size:38px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.03em;color:${
                    cov !== null && cov < 0.85 ? "var(--unsound)" : "inherit"
                  }`,
                },
                cov === null ? "n/a" : pct(cov),
              ),
            ),
          ),
          caveatList(f.caveats),
        ),
      ),
    );
  } catch (err) {
    body = errorCard(err);
  }

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "One area, one figure"),
    h(
      "p",
      { class: "view-dek" },
      "The same call an agent makes with query_figure. The reference beside the heading is " +
        "what a finding cites, and it is the same string the tool returns.",
    ),
    h(
      "div",
      { class: "controls" },
      field("Area", select(state.area, areaOptions(), (v) => { state.area = v; rerender(); })),
      field("Measure", select(state.measure, measureOptions(), (v) => { state.measure = v; rerender(); })),
      field("Reference year", select(state.period, vintageOptions(), (v) => { state.period = v; rerender(); })),
    ),
    body,
  );
}

// ------------------------------------------------------------------ ranking

export function renderRanking(rerender: () => void): HTMLElement {
  let body: HTMLElement;
  try {
    const r = rankAreas({
      measure: state.measure,
      period: state.period,
      direction: state.rankDirection,
      limit: state.rankLimit,
      adjustForCoverage: state.rankAdjust,
    });
    body = h("div", {}, reliabilityBanner(r), rankingTable(r), caveatList(r.caveats));
  } catch (err) {
    body = errorCard(err);
  }

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "Ranking areas"),
    h(
      "p",
      { class: "view-dek" },
      "A ranking is the fastest way to get a statistic wrong. The tool grades its own " +
        "output, because whether a ranking can be quoted depends on facts about the data " +
        "that are not visible in the ranking.",
    ),
    h(
      "div",
      { class: "controls" },
      field("Measure", select(state.measure, measureOptions(), (v) => { state.measure = v; rerender(); })),
      field("Reference year", select(state.period, vintageOptions(), (v) => { state.period = v; rerender(); })),
      field(
        "Direction",
        select(
          state.rankDirection,
          [
            { value: "highest", label: "Highest first" },
            { value: "lowest", label: "Lowest first" },
          ],
          (v) => { state.rankDirection = v as "highest" | "lowest"; rerender(); },
        ),
      ),
      field(
        "Rows",
        select(
          String(state.rankLimit),
          [5, 10, 15, 20, 30].map((n) => ({ value: String(n), label: String(n) })),
          (v) => { state.rankLimit = Number(v); rerender(); },
        ),
      ),
      h(
        "label",
        { class: "check" },
        h("input", {
          type: "checkbox",
          checked: state.rankAdjust,
          onchange: (e: Event) => {
            state.rankAdjust = (e.target as HTMLInputElement).checked;
            rerender();
          },
        }),
        "Adjust for reported coverage",
      ),
    ),
    body,
  );
}

function reliabilityBanner(r: Ranking): HTMLElement {
  return h(
    "div",
    {
      class: `caveat${r.reliability === "unsound" ? " blocking" : ""}`,
      style: r.reliability === "sound" ? "border-left-color:var(--sound)" : "",
    },
    h(
      "p",
      { class: "ct", style: "display:flex;align-items:center;gap:9px" },
      h("span", { class: `badge ${r.reliability}` }, r.reliability),
      "Reliability of this ranking",
    ),
    h("p", { class: "cb" }, r.reliabilityReason),
    h("p", { class: "cs" }, `ref ${r.ref}`),
  );
}

function rankingTable(r: Ranking): HTMLElement {
  return h(
    "div",
    { class: "tablewrap", style: "margin-top:14px" },
    h(
      "table",
      {},
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { class: "r" }, "#"),
          h("th", {}, "Area"),
          h("th", { class: "r" }, r.measure),
          h("th", { class: "r" }, "Coverage"),
          h("th", {}, ""),
        ),
      ),
      h(
        "tbody",
        {},
        ...r.rows.map((row) =>
          h(
            "tr",
            { class: row.understated ? "flag" : "" },
            h("td", { class: "r" }, String(row.rank)),
            h("td", {}, row.area),
            h("td", { class: "r" }, fmt(row.value)),
            h("td", { class: "r" }, row.coverage === null ? "n/a" : pct(row.coverage)),
            h(
              "td",
              {},
              row.understated
                ? h("span", { class: "badge unsound" }, "understated")
                : null,
            ),
          ),
        ),
      ),
    ),
  );
}

// ------------------------------------------------------------------ compare

export function renderCompare(rerender: () => void): HTMLElement {
  let body: HTMLElement;
  try {
    const c = compareVintages({
      area: state.area,
      measure: state.measure,
      from: state.compareFrom,
      to: state.compareTo,
    });
    body = compareBody(c);
  } catch (err) {
    body = errorCard(err);
  }

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "Comparing two releases"),
    h(
      "p",
      { class: "view-dek" },
      "The two reference years come from two separate publications. Where an authority's " +
        "reporting coverage moved between them, the change in the counts is partly a change " +
        "in reporting, and the tool says so instead of handing back a percentage.",
    ),
    h(
      "div",
      { class: "controls" },
      field("Area", select(state.area, areaOptions(), (v) => { state.area = v; rerender(); })),
      field("Measure", select(state.measure, measureOptions(), (v) => { state.measure = v; rerender(); })),
      field("From", select(state.compareFrom, vintageOptions(), (v) => { state.compareFrom = v; rerender(); })),
      field("To", select(state.compareTo, vintageOptions(), (v) => { state.compareTo = v; rerender(); })),
    ),
    body,
  );
}

function compareBody(c: Comparison): HTMLElement {
  // Neither basis is coloured as the good one. Colouring the fall green and the rise red
  // would tell the reader which number to believe, which is the judgement this screen
  // exists to hand back to them.
  return h(
    "div",
    {},
    h(
      "div",
      { class: "basis" },
      h(
        "div",
        { class: `b${c.signFlips ? " disagree" : ""}` },
        h("span", { class: "lab" }, "As reported"),
        h("span", { class: "big" }, signed(c.raw.percent)),
        h(
          "span",
          { class: "sub" },
          `${fmt(c.from.value)} to ${fmt(c.to.value)} households` +
            (c.from.coverage !== null && c.to.coverage !== null
              ? `, at ${pct(c.from.coverage)} then ${pct(c.to.coverage)} coverage`
              : ""),
        ),
      ),
      c.coverageAdjusted
        ? h(
            "div",
            { class: `b${c.signFlips ? " disagree" : ""}` },
            h("span", { class: "lab" }, "On the same reporting basis"),
            h("span", { class: "big" }, signed(c.coverageAdjusted.percent)),
            h(
              "span",
              { class: "sub" },
              "each year divided by that year's reported coverage",
            ),
          )
        : null,
    ),
    c.signFlips
      ? h(
          "div",
          { class: "caveat blocking" },
          h("p", { class: "ct" }, "The two bases disagree about the direction of travel"),
          h(
            "p",
            { class: "cb" },
            `Published as reported, ${c.area} went ${c.raw.percent >= 0 ? "up" : "down"}. ` +
              `Published on the same reporting basis, it went ${
                c.coverageAdjusted!.percent >= 0 ? "up" : "down"
              }. One of these sentences will mislead a reader, and which one depends on a ` +
              "judgement nobody can make from the data alone.",
          ),
        )
      : null,
    h(
      "div",
      { class: "card", style: "margin-top:14px" },
      h(
        "div",
        { class: "hd" },
        h("h4", {}, "Verdict"),
        h(
          "span",
          { style: "display:flex;gap:6px" },
          refChip(c.ref),
          refChip(c.refFrom),
          refChip(c.refTo),
        ),
      ),
      h("div", { class: "bd" }, h("p", { style: "margin:0" }, c.verdict)),
    ),
    caveatList(c.caveats),
  );
}

// ------------------------------------------------------------ housing costs

export function renderHousing(rerender: () => void): HTMLElement {
  const c = catalogue();
  let body: HTMLElement;
  try {
    const r = lhaRate({ brma: state.brma, year: state.lhaYear, bedrooms: state.lhaBeds });
    body = h(
      "div",
      { class: "card" },
      h(
        "div",
        { class: "hd" },
        h("h4", {}, `${r.brma}, ${r.year}`),
        refChip(r.ref),
      ),
      h(
        "div",
        { class: "bd" },
        h(
          "div",
          { style: "display:flex;gap:34px;flex-wrap:wrap;align-items:baseline" },
          h(
            "div",
            {},
            h("span", { style: "font-family:var(--mono);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);display:block" }, "Weekly rate"),
            h("span", { style: "font-size:38px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.03em" }, `£${r.weekly.toFixed(2)}`),
          ),
          h(
            "div",
            {},
            h("span", { style: "font-family:var(--mono);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);display:block" }, "Monthly equivalent"),
            h("span", { style: "font-size:38px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.03em" }, `£${fmt(r.monthlyEquivalent)}`),
          ),
        ),
        caveatList(r.caveats),
      ),
    );
  } catch (err) {
    body = errorCard(err);
  }

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "Housing allowance rates"),
    h(
      "p",
      { class: "view-dek" },
      "A second dataset, to show the tool layer is not one bespoke wrapper. The trap here " +
        "is different: a rate that does not move between two years was frozen by policy, " +
        "which is not the same as local rents holding steady.",
    ),
    h(
      "div",
      { class: "controls" },
      field(
        "Rental market area",
        select(state.brma, c.lha.areas.map((a) => ({ value: a.name, label: a.name })), (v) => {
          state.brma = v;
          rerender();
        }),
      ),
      field(
        "Year",
        select(state.lhaYear, c.lha.years.map((y) => ({ value: y, label: y })), (v) => {
          state.lhaYear = v;
          rerender();
        }),
      ),
      field(
        "Bedrooms",
        select(
          state.lhaBeds,
          c.lha.bedroom_categories.map((b) => ({ value: b.id, label: b.label })),
          (v) => { state.lhaBeds = v; rerender(); },
        ),
      ),
    ),
    body,
  );
}

export function findingCounts() {
  const all = allFindings();
  return {
    total: all.length,
    awaiting: all.filter((f) => f.status === "awaiting-signoff").length,
    signed: all.filter((f) => f.status === "signed").length,
  };
}
