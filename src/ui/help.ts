// How to drive this page with an agent. Judges open a live URL and need to know, in
// fifteen seconds, what to do with it and which browser will work.

import type { RegistrationReport } from "../webmcp/register.js";
import { TOOLS } from "../webmcp/tools.js";
import { h } from "./dom.js";

const PROMPTS = [
  "How did Hillingdon's households owed a homelessness duty change between 2022-23 and 2023-24? Draft what you conclude and send it for sign-off.",
  "Which ten local authorities had the most households owed a duty in 2023-24? Is that ranking safe to publish?",
  "Newham reports the lowest coverage in England. What does that mean for its figures?",
  "What was the two bedroom Local Housing Allowance rate in Ashford in 2020, and can I compare it with 2019?",
];

export function helpDialog(report: RegistrationReport | null): HTMLDialogElement {
  const dlg = h("dialog", {}) as HTMLDialogElement;

  const status = !report?.supported
    ? h(
        "div",
        { class: "caveat blocking" },
        h("p", { class: "ct" }, "No model context API in this browser"),
        h(
          "p",
          { class: "cb" },
          "The page works as a normal workbench, but no agent can call its tools here. Open " +
            "it in the ChatGPT desktop app's browser, or in Chrome 149 or later with WebMCP " +
            "enabled.",
        ),
      )
    : h(
        "div",
        { class: "caveat", style: "border-left-color:var(--sound)" },
        h(
          "p",
          { class: "ct" },
          report.source === "polyfill"
            ? `${report.registered.length} tools registered through the polyfill`
            : `${report.registered.length} tools registered natively (${report.source.replace("native-", "")}.modelContext)`,
        ),
        h(
          "p",
          { class: "cb" },
          report.source === "polyfill"
            ? "This browser has no native model context API, so the page installed the " +
              "WebMCP polyfill. Tools are registered and inspectable, and an agent that " +
              "speaks WebMCP can call them."
            : "The browser supplied the API. Your agent should see these tools in its site " +
              "tools list.",
        ),
      );

  dlg.appendChild(
    h(
      "div",
      { class: "dhd" },
      h("h3", {}, "Driving this with an agent"),
      h("button", { class: "ghost", onclick: () => dlg.close() }, "Close"),
    ),
  );

  dlg.appendChild(
    h(
      "div",
      { class: "dbd" },
      status,

      h("h4", {}, "Where it works"),
      h(
        "ol",
        { class: "steps" },
        h(
          "li",
          {},
          "ChatGPT desktop app, in its built-in browser, on a model that supports site " +
            "tools. Open the page, then check Site tools in the address bar to see the list.",
        ),
        h(
          "li",
          {},
          "Chrome 149 or later with WebMCP enabled. The tools also show up under " +
            "Application, WebMCP in DevTools, where you can run any of them by hand.",
        ),
        h(
          "li",
          {},
          "Anywhere else the polyfill installs the API, so the tools are registered and " +
            "readable even if no agent is present to call them.",
        ),
      ),

      h("h4", {}, "Things worth asking"),
      ...PROMPTS.map((p) =>
        h(
          "pre",
          {
            style: "cursor:copy",
            title: "Click to copy",
            onclick: (e: Event) => {
              navigator.clipboard?.writeText(p);
              (e.currentTarget as HTMLElement).style.borderColor = "var(--sound)";
            },
          },
          p,
        ),
      ),

      h("h4", {}, `The ${TOOLS.length} tools`),
      h(
        "p",
        {},
        "Read tools expose the data, navigation tools move this interface so you can see " +
          "what the agent is looking at, and write tools change state and are gated.",
      ),
      h(
        "div",
        { class: "tablewrap" },
        h(
          "table",
          {},
          h(
            "thead",
            {},
            h("tr", {}, h("th", {}, "Tool"), h("th", {}, "Tier"), h("th", {}, "What it does")),
          ),
          h(
            "tbody",
            {},
            ...TOOLS.map((t) =>
              h(
                "tr",
                {},
                h("td", { class: "mono", style: "white-space:nowrap" }, t.name),
                h(
                  "td",
                  {},
                  h(
                    "span",
                    { class: `badge ${t.kind === "write" ? "qualified" : "neutral"}` },
                    t.kind,
                  ),
                ),
                h("td", { style: "font-size:12.5px;color:var(--muted)" }, t.title),
              ),
            ),
          ),
        ),
      ),

      h("h4", {}, "The tool that is not here"),
      h(
        "p",
        {},
        "There is no sign_finding. An agent can draft a claim and hand it over, and that " +
          "is where its authority stops. Signing is done by a person on the findings board, " +
          "and no amount of prompting gets an agent past it, because the capability does " +
          "not exist to be prompted into.",
      ),
    ),
  );

  return dlg;
}
