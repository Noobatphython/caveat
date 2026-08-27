// The agent activity rail. Always on screen, so the person at the workbench can see what
// the agent is doing while it does it rather than reading about it afterwards.

import { auditLog, auditTotals, clearAudit, estimateTokens } from "../engine/audit.js";
import { clear, h } from "./dom.js";

export function renderRail(root: HTMLElement): void {
  const totals = auditTotals();
  const log = auditLog();

  clear(root);
  root.appendChild(
    h(
      "div",
      { class: "rail-hd" },
      h("h4", {}, "Agent activity"),
      h(
        "button",
        {
          class: "ghost",
          style: "padding:3px 9px;font-size:12px",
          onclick: () => clearAudit(),
        },
        "Clear",
      ),
    ),
  );
  root.appendChild(
    h(
      "div",
      { class: "rail-totals" },
      h("div", {}, h("span", { class: "lab" }, "Calls"), h("span", { class: "val" }, String(totals.calls))),
      h("div", {}, h("span", { class: "lab" }, "Refused"), h("span", { class: "val" }, String(totals.refused))),
      h(
        "div",
        {},
        h("span", { class: "lab" }, "Tokens out"),
        h("span", { class: "val" }, String(estimateTokens(totals.chars))),
      ),
    ),
  );

  const list = h("div", { class: "rail-log" });
  if (!log.length) {
    list.appendChild(
      h(
        "div",
        { style: "padding:26px 18px;color:var(--muted);font-size:13px" },
        h("p", { style: "margin:0 0 8px" }, "Nothing yet."),
        h(
          "p",
          { style: "margin:0;color:var(--faint);font-size:12.5px" },
          "When an agent calls a tool on this page, every call lands here with its " +
            "arguments, what came back, and what it cost.",
        ),
      ),
    );
  } else {
    for (const e of log.slice().reverse()) {
      list.appendChild(
        h(
          "div",
          { class: `entry${e.outcome === "refused" ? " refused" : ""}` },
          h(
            "div",
            { class: "eh" },
            h("span", { class: `dot-kind ${e.kind}` }),
            h("span", { class: "tool" }, e.tool),
            h("span", { class: "meta" }, `${e.ms}ms · ${e.chars}c`),
          ),
          Object.keys(e.args).length
            ? h("div", { class: "args" }, JSON.stringify(e.args))
            : null,
          h("div", { class: "sum" }, e.summary),
        ),
      );
    }
  }
  root.appendChild(list);
}
