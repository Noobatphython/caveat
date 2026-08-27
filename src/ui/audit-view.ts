// The audit view: the log of what the agent did, and the measurement panel.
//
// Chrome's framing for WebMCP is "give agents tools, not DOM", quantified as a handful of
// callable tools against dozens of DOM nodes. The panel below measures that on this page
// rather than asserting it. Both sides of the comparison are produced live: the tool side
// by calling the tool, the markup side by rendering the same answer as HTML and measuring
// what an agent would have to read to get the same information out of it.

import { auditLog, auditTotals, clearAudit, estimateTokens } from "../engine/audit.js";
import { rankAreas } from "../engine/query.js";
import { renderRanking } from "../webmcp/render.js";
import { h } from "./dom.js";

const TASK =
  "Rank the ten local authorities with the most households owed a homelessness duty in " +
  "2023-24, and establish whether that ranking is safe to publish.";

interface Delta {
  toolCalls: number;
  toolChars: number;
  toolMs: number;
  domElements: number;
  domChars: number;
  domCarriesCoverage: boolean;
  domCarriesVerdict: boolean;
}

function measure(): Delta {
  const t0 = performance.now();
  const ranking = rankAreas({ measure: "total_owed_duty", period: "2023-24", limit: 10 });
  const toolText = renderRanking(ranking);
  const toolMs = performance.now() - t0;

  // The markup side. This is the same answer laid out as a page: a table an agent would
  // have to locate, traverse and interpret. It is rendered offscreen and measured, not
  // estimated.
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:-99999px;top:0";
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  for (const label of ["Rank", "Local authority", "Households owed a duty", "Reported coverage"]) {
    const th = document.createElement("th");
    th.textContent = label;
    hr.appendChild(th);
  }
  thead.appendChild(hr);
  table.appendChild(thead);
  const tbody = document.createElement("tbody");
  for (const row of ranking.rows) {
    const tr = document.createElement("tr");
    for (const cell of [
      String(row.rank),
      row.area,
      row.value.toLocaleString("en-GB"),
      row.coverage === null ? "n/a" : `${(row.coverage * 100).toFixed(1)}%`,
    ]) {
      const td = document.createElement("td");
      const span = document.createElement("span");
      span.textContent = cell;
      td.appendChild(span);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  host.appendChild(table);
  document.body.appendChild(host);
  const domElements = host.querySelectorAll("*").length;
  const domChars = host.innerHTML.length;
  host.remove();

  return {
    toolCalls: 1,
    toolChars: toolText.length,
    toolMs: Math.round(toolMs * 100) / 100,
    domElements,
    domChars,
    domCarriesCoverage: true,
    domCarriesVerdict: false,
  };
}

export function renderAuditView(rerender: () => void): HTMLElement {
  const totals = auditTotals();
  const log = auditLog();
  const d = measure();

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "What the agent did, and what it cost"),
    h(
      "p",
      { class: "view-dek" },
      "Every tool call is timed, measured and written down here while it happens. Nothing " +
        "an agent does in this workbench is invisible to the person sitting at it.",
    ),

    h("h3", { class: "sec" }, "Tools against markup, measured on this page"),
    h(
      "div",
      { class: "card" },
      h("div", { class: "hd" }, h("h4", {}, "The task"), h("span", { class: "badge neutral" }, "measured live")),
      h(
        "div",
        { class: "bd" },
        h("p", { style: "margin-top:0;font-family:var(--serif);font-size:15.5px" }, TASK),
        h(
          "div",
          { class: "grid2", style: "margin-top:16px" },
          h(
            "div",
            { class: "stat" },
            h("span", { class: "lab" }, "Through the tool layer"),
            h("span", { class: "val" }, `${d.toolCalls} call`),
            h(
              "span",
              { class: "sub" },
              `${d.toolChars} characters returned, about ${estimateTokens(
                d.toolChars,
              )} tokens, in ${d.toolMs} ms`,
            ),
          ),
          h(
            "div",
            { class: "stat" },
            h("span", { class: "lab" }, "Reading the same answer as markup"),
            h("span", { class: "val" }, `${d.domElements} elements`),
            h(
              "span",
              { class: "sub" },
              `${d.domChars} characters of HTML, about ${estimateTokens(d.domChars)} tokens, ` +
                `before any page chrome`,
            ),
          ),
        ),
        h(
          "p",
          { style: "margin:16px 0 0;color:var(--muted);font-size:13px" },
          `That is roughly ${Math.round((d.domChars / d.toolChars) * 10) / 10} times the ` +
            "characters for the same ten rows, and the markup is the generous case: it is " +
            "the table alone, with no header, navigation or surrounding page, and an agent " +
            "would first have to find it.",
        ),
        h(
          "div",
          { class: "caveat" },
          h("p", { class: "ct" }, "The part that does not show up in the character count"),
          h(
            "p",
            { class: "cb" },
            "Both columns carry the coverage figure, because this page chooses to print it. " +
              "Only the tool result carries the verdict that the ranking is unsound and why. " +
              "An agent reading the markup gets the numbers and has to invent the judgement, " +
              "which is the failure this whole workbench exists to prevent. Fewer tokens is " +
              "the smaller half of the argument.",
          ),
        ),
      ),
    ),

    h("h3", { class: "sec" }, "Session totals"),
    h(
      "div",
      { class: "grid3" },
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Tool calls"),
        h("span", { class: "val" }, String(totals.calls)),
        h(
          "span",
          { class: "sub" },
          `${totals.byKind.read} read, ${totals.byKind.navigate} navigate, ${totals.byKind.write} write`,
        ),
      ),
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Refused"),
        h("span", { class: "val" }, String(totals.refused)),
        h("span", { class: "sub" }, "calls the tool layer declined to answer as asked"),
      ),
      h(
        "div",
        { class: "stat" },
        h("span", { class: "lab" }, "Returned to the agent"),
        h("span", { class: "val" }, String(estimateTokens(totals.chars))),
        h("span", { class: "sub" }, `estimated tokens across ${totals.calls} calls`),
      ),
    ),

    h(
      "div",
      { style: "display:flex;align-items:center;justify-content:space-between;margin:28px 0 10px" },
      h("h3", { class: "sec", style: "margin:0" }, "Full log"),
      h(
        "button",
        { class: "ghost", onclick: () => { clearAudit(); rerender(); } },
        "Clear log",
      ),
    ),
    log.length
      ? h(
          "div",
          { class: "tablewrap" },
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
                h("th", {}, "Tool"),
                h("th", {}, "Kind"),
                h("th", {}, "Arguments"),
                h("th", {}, "Result"),
                h("th", { class: "r" }, "ms"),
                h("th", { class: "r" }, "chars"),
              ),
            ),
            h(
              "tbody",
              {},
              ...log
                .slice()
                .reverse()
                .map((e) =>
                  h(
                    "tr",
                    { class: e.outcome === "refused" ? "flag" : "" },
                    h("td", { class: "r" }, String(e.seq)),
                    h("td", { class: "mono" }, e.tool),
                    h(
                      "td",
                      {},
                      h(
                        "span",
                        { class: `badge ${e.outcome === "refused" ? "unsound" : "neutral"}` },
                        e.kind,
                      ),
                    ),
                    h("td", { class: "mono", style: "max-width:240px;word-break:break-word;font-size:11.5px" }, JSON.stringify(e.args)),
                    h("td", { style: "max-width:320px;font-size:12.5px;color:var(--muted)" }, e.summary),
                    h("td", { class: "r" }, String(e.ms)),
                    h("td", { class: "r" }, String(e.chars)),
                  ),
                ),
            ),
          ),
        )
      : h(
          "div",
          { class: "empty" },
          h("p", {}, "No tool calls yet."),
          h(
            "p",
            { class: "hint" },
            "Open this page in an agent-capable browser and ask it a question about the data.",
          ),
        ),
  );
}
