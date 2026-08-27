// Temporary accommodation.
//
// The screen puts the two rankings beside each other, because the argument is not that the
// count is wrong. Both columns are true. The argument is that they are answers to different
// questions, and a reader shown only the left one will think they were shown the right one.

import { catalogue } from "../engine/data.js";
import { ta, taFigure, taRank } from "../engine/ta.js";
import { fmt } from "../engine/query.js";
import { h, refChip } from "./dom.js";

export const taState = {
  measure: "ta_total",
  limit: 10,
  area: "Birmingham",
};

export function renderTa(rerender: () => void): HTMLElement {
  if (!catalogue().ta) {
    return h(
      "div",
      {},
      h("h2", { class: "view-title" }, "Temporary accommodation"),
      h(
        "div",
        { class: "empty" },
        h("p", {}, "This series is not loaded."),
        h("p", { class: "hint" }, "Run npm run data with the quarterly release present."),
      ),
    );
  }

  const d = ta();
  const eng = d.values["E92000001"] ?? {};

  const byCount = taRank({ measure: "ta_total", limit: taState.limit });
  const byRate = taRank({ measure: "ta_per_thousand", limit: taState.limit });
  const rateRank = new Map(byRate.rows.map((r) => [r.areaCode, r.rank]));

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "Temporary accommodation"),
    h(
      "p",
      { class: "view-dek" },
      `The current quarterly release, ${d.period.reference_period}, published ` +
        `${d.period.published}. A different trap from the flows tables: here the publisher ` +
        `gives a count and a rate, and a ranking by the count is close to a ranking by how ` +
        `many households an authority contains.`,
    ),

    h(
      "div",
      { class: "grid3" },
      stat("Households in temporary accommodation", fmt(eng.ta_total ?? 0), "England, on the last day of the quarter"),
      stat("Children in temporary accommodation", fmt(eng.children_in_ta ?? 0), "in those households"),
      stat(
        "Families in B&B beyond six weeks",
        fmt(eng.ta_bb_children_6wk ?? 0),
        "the statutory limit is six weeks",
      ),
      stat(
        "Placed outside their own authority",
        fmt(eng.ta_out_of_area ?? 0),
        "owed a duty by one council, housed by another",
      ),
    ),

    h("h3", { class: "sec" }, "The same authorities, ranked two ways"),
    h(
      "div",
      { class: "grid2" },
      rankCard(
        "By count",
        "Households in temporary accommodation",
        byCount.ref,
        byCount.rows.map((r) => ({
          rank: r.rank,
          area: r.area,
          value: fmt(r.value),
          note:
            (rateRank.get(r.areaCode) ?? Infinity) > taState.limit
              ? `not in the top ${taState.limit} by rate`
              : null,
        })),
        byCount.reliability,
      ),
      rankCard(
        "By the publisher's rate",
        "Per thousand households in the area",
        byRate.ref,
        byRate.rows.map((r) => ({
          rank: r.rank,
          area: r.area,
          value: r.value.toFixed(1),
          note: null,
        })),
        byRate.reliability,
      ),
    ),

    h(
      "div",
      { class: "caveat blocking", style: "margin-top:16px" },
      h("p", { class: "ct" }, "Why this matters more than it looks"),
      h(
        "p",
        { class: "cb" },
        byCount.reliabilityReason,
      ),
    ),

    h("h3", { class: "sec" }, "One authority"),
    h(
      "div",
      { class: "controls" },
      h(
        "div",
        { class: "field" },
        h("label", {}, "Area"),
        h(
          "select",
          {
            onchange: (e: Event) => {
              taState.area = (e.target as HTMLSelectElement).value;
              rerender();
            },
          },
          ...d.areas
            .filter((a) => a.type === "local-authority")
            .map((a) =>
              h("option", { value: a.name, selected: a.name === taState.area }, a.name),
            ),
        ),
      ),
    ),
    areaCard(),
  );
}

function areaCard(): HTMLElement {
  try {
    const count = taFigure({ area: taState.area, measure: "ta_total" });
    const rate = taFigure({ area: taState.area, measure: "ta_per_thousand" });
    return h(
      "div",
      { class: "card" },
      h(
        "div",
        { class: "hd" },
        h("h4", {}, taState.area),
        h("span", { style: "display:flex;gap:6px" }, refChip(count.ref), refChip(rate.ref)),
      ),
      h(
        "div",
        { class: "bd" },
        h(
          "div",
          { style: "display:flex;gap:40px;flex-wrap:wrap;align-items:baseline" },
          bigNumber("In temporary accommodation", count.value === null ? "n/a" : fmt(count.value)),
          bigNumber(
            "Per thousand households",
            rate.value === null ? "n/a" : rate.value.toFixed(1),
          ),
        ),
        h(
          "p",
          { style: "margin:16px 0 0;color:var(--muted);font-size:13px" },
          "Both numbers are the publisher's. The one on the left is the one that gets " +
            "quoted, and it is the one that tells you least about this place.",
        ),
      ),
    );
  } catch (err) {
    return h(
      "div",
      { class: "caveat blocking" },
      h("p", { class: "ct" }, (err as Error).message),
    );
  }
}

function bigNumber(label: string, value: string): HTMLElement {
  return h(
    "div",
    {},
    h(
      "span",
      {
        style:
          "font-family:var(--mono);font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);display:block",
      },
      label,
    ),
    h(
      "span",
      {
        style:
          "font-size:36px;font-weight:600;font-variant-numeric:tabular-nums;letter-spacing:-.03em",
      },
      value,
    ),
  );
}

function stat(label: string, value: string, sub: string): HTMLElement {
  return h(
    "div",
    { class: "stat" },
    h("span", { class: "lab" }, label),
    h("span", { class: "val" }, value),
    h("span", { class: "sub" }, sub),
  );
}

function rankCard(
  title: string,
  subtitle: string,
  ref: string,
  rows: { rank: number; area: string; value: string; note: string | null }[],
  reliability: string,
): HTMLElement {
  return h(
    "div",
    { class: "card" },
    h(
      "div",
      { class: "hd" },
      h(
        "div",
        {},
        h("h4", {}, title),
        h("span", { style: "font-size:12px;color:var(--muted)" }, subtitle),
      ),
      h(
        "span",
        { style: "display:flex;gap:6px;align-items:center" },
        h("span", { class: `badge ${reliability}` }, reliability),
        refChip(ref),
      ),
    ),
    h(
      "div",
      { class: "tablewrap", style: "border:none;border-radius:0" },
      h(
        "table",
        {},
        h(
          "tbody",
          {},
          ...rows.map((r) =>
            h(
              "tr",
              { class: r.note ? "flag" : "" },
              h("td", { class: "r", style: "width:36px" }, String(r.rank)),
              h(
                "td",
                {},
                r.area,
                r.note
                  ? h(
                      "span",
                      { class: "badge unsound", style: "margin-left:8px" },
                      r.note,
                    )
                  : null,
              ),
              h("td", { class: "r" }, r.value),
            ),
          ),
        ),
      ),
    ),
  );
}
