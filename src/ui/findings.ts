// The findings board.
//
// This is the escalation surface. An agent can put a claim here and hand it over; only a
// person can sign it. The board is deliberately the plainest screen in the product,
// because the decision it asks for is a judgement and not a data question.

import type { Finding } from "../types.js";
import {
  allFindings,
  draftFinding,
  editClaim,
  returnFinding,
  signFinding,
} from "../engine/findings.js";
import { resolve } from "../engine/provenance.js";
import { h, esc, refChip, toast } from "./dom.js";

export function renderFindings(rerender: () => void): HTMLElement {
  const findings = allFindings();

  return h(
    "div",
    {},
    h("h2", { class: "view-title" }, "Findings"),
    h(
      "p",
      { class: "view-dek" },
      "A finding is a sentence somebody intends to publish, plus the references that back " +
        "it. A number in the claim that no cited reference vouches for is marked, and a " +
        "finding cannot be signed while one stands. Signing is a person's act: there is no " +
        "tool for it.",
    ),
    composer(rerender),
    findings.length
      ? h("div", { style: "margin-top:20px" }, ...findings.slice().reverse().map((f) => card(f, rerender)))
      : h(
          "div",
          { class: "empty", style: "margin-top:20px" },
          h("p", {}, "No findings yet."),
          h(
            "p",
            { class: "hint" },
            "Ask your agent to look something up and draft what it concludes, or write one " +
              "yourself above.",
          ),
        ),
  );
}

function composer(rerender: () => void): HTMLElement {
  const claimEl = h("textarea", {
    rows: 3,
    style: "width:100%",
    placeholder:
      "Write the sentence you would publish. For example: Hillingdon's households owed a " +
      "homelessness duty rose 32.1% between 2022-23 and 2023-24 once both years are put on " +
      "the same reporting basis.",
  }) as HTMLTextAreaElement;
  const evEl = h("input", {
    type: "text",
    placeholder: "Refs, comma separated, for example c-1a2b3c4",
    style: "width:100%",
  }) as HTMLInputElement;

  return h(
    "div",
    { class: "card" },
    h("div", { class: "hd" }, h("h4", {}, "Write a finding")),
    h(
      "div",
      { class: "bd" },
      claimEl,
      h("div", { style: "margin-top:10px" }, evEl),
      h(
        "div",
        { style: "margin-top:12px;display:flex;gap:8px;align-items:center" },
        h(
          "button",
          {
            class: "primary",
            onclick: () => {
              const evidence = evEl.value
                .split(/[,\s]+/)
                .map((s) => s.trim())
                .filter(Boolean);
              try {
                draftFinding({ claim: claimEl.value, evidence, by: "human" });
                claimEl.value = "";
                evEl.value = "";
                rerender();
              } catch (err) {
                toast((err as Error).message);
              }
            },
          },
          "Add to the board",
        ),
        h(
          "span",
          { style: "color:var(--faint);font-size:12.5px" },
          "Refs are minted when a figure is fetched. Click any ref on another view to copy it.",
        ),
      ),
    ),
  );
}

function statusBadge(f: Finding): HTMLElement {
  const map: Record<Finding["status"], { cls: string; label: string }> = {
    draft: { cls: "neutral", label: "draft" },
    "awaiting-signoff": { cls: "qualified", label: "awaiting sign-off" },
    signed: { cls: "sound", label: "signed" },
    returned: { cls: "unsound", label: "returned" },
  };
  const m = map[f.status];
  return h("span", { class: `badge ${m.cls}` }, m.label);
}

/** The claim with every unwarranted number marked in place. */
function markedClaim(f: Finding): string {
  let out = esc(f.claim);
  for (const token of f.unwarranted) {
    const safe = esc(token).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![\\d,.])${safe}(?![\\d,.])`, "g"), `<mark>${esc(token)}</mark>`);
  }
  return out;
}

function card(f: Finding, rerender: () => void): HTMLElement {
  const blocked = f.unwarranted.length > 0;

  const claimNode = h("p", { class: "claim", html: markedClaim(f) });

  const acts: HTMLElement[] = [];

  if (f.status !== "signed") {
    acts.push(
      h(
        "button",
        {
          class: "primary",
          disabled: blocked,
          title: blocked
            ? "This claim states a number nothing cited vouches for. Fix the claim first."
            : "Sign this finding. Only a person can do this.",
          onclick: () => {
            try {
              signFinding(f.id);
              toast(`${f.id} signed`);
              rerender();
            } catch (err) {
              toast((err as Error).message);
            }
          },
        },
        "Sign",
      ),
    );
    acts.push(
      h(
        "button",
        {
          class: "ghost",
          onclick: () => {
            const note = prompt("Send back with a reason:", "Rewrite on the reported basis and say so.");
            if (note === null) return;
            returnFinding(f.id, note);
            rerender();
          },
        },
        "Send back",
      ),
    );
  }

  acts.push(
    h(
      "button",
      {
        class: "ghost",
        onclick: () => {
          const ta = h("textarea", {}, f.claim) as HTMLTextAreaElement;
          claimNode.replaceWith(ta);
          ta.focus();
          ta.addEventListener("blur", () => {
            editClaim(f.id, ta.value);
            rerender();
          });
        },
      },
      "Edit claim",
    ),
  );

  return h(
    "div",
    { class: `finding ${f.status === "awaiting-signoff" ? "awaiting" : f.status}` },
    h(
      "div",
      { class: "fhead" },
      h("span", { class: "fid" }, f.id),
      statusBadge(f),
      h("span", { class: "badge neutral" }, `drafted by ${f.createdBy}`),
      blocked ? h("span", { class: "badge unsound" }, `${f.unwarranted.length} unwarranted`) : null,
      f.blockers.length
        ? h("span", { class: "badge qualified" }, `${f.blockers.length} blocking caveat${f.blockers.length > 1 ? "s" : ""}`)
        : null,
    ),
    claimNode,
    blocked
      ? h(
          "div",
          { class: "caveat blocking" },
          h(
            "p",
            { class: "ct" },
            `Nothing cited vouches for ${f.unwarranted.join(", ")}`,
          ),
          h(
            "p",
            { class: "cb" },
            "Either cite the figure that produced the number, or rewrite the claim. Until " +
              "then this finding cannot be signed.",
          ),
        )
      : null,
    h(
      "div",
      { class: "ev" },
      h("span", { class: "lab" }, "Evidence"),
      ...f.evidence.map((ref) => {
        const entry = resolve(ref);
        return h(
          "span",
          { title: entry ? entry.label : "unknown reference", style: "display:inline-flex;gap:5px;align-items:center" },
          refChip(ref),
          entry ? h("span", { style: "font-size:12px;color:var(--muted)" }, entry.label) : null,
        );
      }),
    ),
    ...f.blockers.map((b) =>
      h(
        "div",
        { class: "caveat blocking" },
        h("p", { class: "ct" }, `Must state: ${b.title}`),
        h("p", { class: "cb" }, b.detail),
      ),
    ),
    f.note ? h("p", { style: "color:var(--unsound);font-size:13px;margin:8px 0 0" }, `Sent back: ${f.note}`) : null,
    h("div", { class: "acts" }, ...acts),
  );
}
