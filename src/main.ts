// Application entry. Loads the data, draws the shell, registers the tools.

import "./styles.css";

import { loadCatalogue } from "./engine/data.js";
import { onAuditChange } from "./engine/audit.js";
import { onFindingsChange } from "./engine/findings.js";
import { registerTools, type RegistrationReport } from "./webmcp/register.js";
import { setNavigator } from "./webmcp/tools.js";
import { clear, h, toast } from "./ui/dom.js";
import { renderRail } from "./ui/rail.js";
import { helpDialog } from "./ui/help.js";
import { renderFindings } from "./ui/findings.js";
import { renderAuditView } from "./ui/audit-view.js";
import { renderTa } from "./ui/ta-view.js";
import {
  findingCounts,
  renderAreas,
  renderCompare,
  renderHousing,
  renderOverview,
  renderRanking,
  state,
} from "./ui/views.js";

const VIEWS: { id: string; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "areas", label: "One area" },
  { id: "ranking", label: "Ranking" },
  { id: "compare", label: "Compare years" },
  { id: "temporary-accommodation", label: "Temporary accom." },
  { id: "housing-costs", label: "Housing costs" },
  { id: "findings", label: "Findings" },
  { id: "audit", label: "Agent activity" },
];

let report: RegistrationReport | null = null;

async function boot() {
  const app = document.getElementById("app")!;
  app.appendChild(
    h(
      "div",
      { style: "padding:60px;text-align:center;color:var(--muted)" },
      "Loading the published tables...",
    ),
  );

  try {
    await loadCatalogue();
  } catch (err) {
    clear(app);
    app.appendChild(
      h(
        "div",
        { style: "padding:60px;text-align:center" },
        h("p", {}, "The datasets could not be loaded."),
        h("p", { style: "color:var(--muted)" }, String(err)),
      ),
    );
    return;
  }

  clear(app);
  const stage = h("main", { class: "stage" });
  const side = h("nav", { class: "side" });
  const rail = h("aside", { class: "rail" });
  const statusPill = h("span", { class: "pill" }, h("span", { class: "dot" }), "checking...");

  const help = helpDialog(null);
  document.body.appendChild(help);

  const header = h(
    "header",
    { class: "top" },
    h(
      "div",
      { class: "brand" },
      h("h1", {}, "Caveat"),
      h("span", { class: "tag" }, "the tools carry the caveats"),
    ),
    h("span", { class: "spacer" }),
    statusPill,
    h(
      "button",
      {
        class: "ghost",
        onclick: () => {
          const fresh = helpDialog(report);
          document.body.appendChild(fresh);
          fresh.showModal();
          fresh.addEventListener("close", () => fresh.remove());
        },
      },
      "Drive this with an agent",
    ),
  );

  app.appendChild(header);
  app.appendChild(h("div", { class: "shell" }, side, stage, rail));

  const rerender = () => {
    drawNav(side, rerender);
    drawStage(stage, rerender);
  };

  // Navigation tools move the same interface a person is looking at. That is the point of
  // having them: the screen and the agent's answer stay in step.
  setNavigator({
    openView(view: string) {
      state.view = view;
      rerender();
      return `Opened the ${view} view. The person at the workbench can see it now.`;
    },
    focusArea(area: string) {
      state.area = area;
      state.view = "areas";
      rerender();
      return `Focused ${area}. The workbench is showing its figures and reported coverage.`;
    },
  });

  onAuditChange(() => {
    renderRail(rail);
    if (state.view === "audit" || state.view === "overview") drawStage(stage, rerender);
  });
  onFindingsChange(() => {
    drawNav(side, rerender);
    if (state.view === "findings") drawStage(stage, rerender);
  });

  rerender();
  renderRail(rail);

  report = await registerTools();
  paintStatus(statusPill);
  if (report.failed.length) {
    toast(`${report.failed.length} tools failed to register. See the console.`);
    console.warn("Tool registration failures", report.failed);
  }
}

function paintStatus(pill: HTMLElement) {
  clear(pill);
  if (!report?.supported) {
    pill.className = "pill warn";
    pill.append(h("span", { class: "dot" }), "no model context API");
    pill.title =
      "This browser exposes no model context API and the polyfill did not install. The " +
      "workbench still works for a person.";
    return;
  }
  pill.className = "pill live";
  const label =
    report.source === "polyfill"
      ? `${report.registered.length} tools · polyfill`
      : `${report.registered.length} tools · native`;
  pill.append(h("span", { class: "dot" }), label);
  pill.title =
    report.source === "polyfill"
      ? "Registered through the WebMCP polyfill, so the tools exist even where the browser " +
        "has no native API."
      : `Registered on ${report.source.replace("native-", "")}.modelContext.`;
}

function drawNav(side: HTMLElement, rerender: () => void) {
  const counts = findingCounts();
  clear(side);
  side.appendChild(
    h(
      "div",
      { class: "group" },
      h("div", { class: "lab" }, "Workbench"),
      ...VIEWS.map((v) =>
        h(
          "a",
          {
            class: state.view === v.id ? "on" : "",
            href: `#${v.id}`,
            onclick: (e: Event) => {
              e.preventDefault();
              state.view = v.id;
              rerender();
            },
          },
          v.label,
          v.id === "findings" && counts.total
            ? h(
                "span",
                { class: "count" },
                counts.awaiting ? `${counts.awaiting} to sign` : String(counts.total),
              )
            : null,
        ),
      ),
    ),
  );
  side.appendChild(
    h(
      "div",
      { class: "group" },
      h("div", { class: "lab" }, "Sources"),
      h(
        "p",
        { style: "font-size:12px;color:var(--muted);padding:0 9px;margin:0;line-height:1.5" },
        "Statutory homelessness case flows and the current quarterly temporary " +
          "accommodation tables, MHCLG. Local Housing Allowance rates, VOA. All under the " +
          "Open Government Licence v3.0.",
      ),
    ),
  );
}

function drawStage(stage: HTMLElement, rerender: () => void) {
  clear(stage);
  let node: HTMLElement;
  switch (state.view) {
    case "areas": node = renderAreas(rerender); break;
    case "ranking": node = renderRanking(rerender); break;
    case "compare": node = renderCompare(rerender); break;
    case "temporary-accommodation": node = renderTa(rerender); break;
    case "housing-costs": node = renderHousing(rerender); break;
    case "findings": node = renderFindings(rerender); break;
    case "audit": node = renderAuditView(rerender); break;
    default: node = renderOverview(rerender);
  }
  stage.appendChild(node);
  stage.scrollTop = 0;
}

boot();
