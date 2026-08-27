// Findings.
//
// A finding is a written claim plus the references that back it. This module holds the
// one rule the whole product exists to enforce: a number that appears in a claim must be
// vouched for by a reference the claim cites. A claim containing a number nothing vouches
// for is unwarranted, and an unwarranted finding cannot be escalated or signed.
//
// There is deliberately no sign function exposed to the tool layer. An agent can draft
// and it can escalate. Only a person, in the interface, can sign.

import type { AppliedCaveat, Finding } from "../types.js";
import { known, resolve } from "./provenance.js";

const findings: Finding[] = [];
let counter = 0;
const listeners = new Set<() => void>();

export function onFindingsChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit() {
  for (const fn of listeners) fn();
}

export function allFindings(): Finding[] {
  return [...findings];
}

export function getFinding(id: string): Finding | undefined {
  return findings.find((f) => f.id === id);
}

export function resetFindings(): void {
  findings.length = 0;
  counter = 0;
  emit();
}

// ---------------------------------------------------------------------------
// Warranting
// ---------------------------------------------------------------------------

/** Numbers written in prose, as they appear: "295,510", "32.1%", "0.354", "2023". */
const NUMBER = /-?\d[\d,]*(?:\.\d+)?%?/g;

/** A reference year as the publisher writes it: 2023-24. */
const PERIOD = /\b\d{4}-\d{2}\b/g;

function toNumber(token: string): number {
  return Number(token.replace(/,/g, "").replace(/%$/, ""));
}

/** Trailing-zero granularity of a written number: "296,000" -> 1000, "295,510" -> 10. */
function grainOf(token: string): number {
  const digits = token.replace(/[,%]/g, "");
  if (digits.includes(".")) {
    const dp = digits.split(".")[1].length;
    return Math.pow(10, -dp);
  }
  const zeros = /0*$/.exec(digits)?.[0].length ?? 0;
  return Math.pow(10, Math.min(zeros, 3));
}

function vouchedBy(token: string, refs: string[]): boolean {
  const want = toNumber(token);
  if (!Number.isFinite(want)) return true;
  const grain = grainOf(token);

  for (const ref of refs) {
    const entry = resolve(ref);
    if (!entry) continue;

    // A four digit number that matches a period the reference speaks about is a year,
    // not a quantity.
    if (/^\d{4}$/.test(token.replace(/,/g, ""))) {
      if (entry.periods.some((p) => p.includes(token))) return true;
    }

    for (const v of entry.vouches) {
      if (v === want) return true;
      // A writer may legitimately round: "roughly 296,000" for 295,510.
      if (Math.abs(Math.round(v / grain) * grain - want) < 1e-9) return true;
      // Or state a magnitude without its sign: "fell 7.2%" for -7.2.
      if (Math.abs(Math.abs(v) - Math.abs(want)) < 1e-9) return true;
    }
  }
  return false;
}

export interface WarrantCheck {
  unwarranted: string[];
  blockers: AppliedCaveat[];
  unknownRefs: string[];
}

export function checkWarrant(claim: string, evidence: string[]): WarrantCheck {
  const unknownRefs = evidence.filter((r) => !known(r));
  const usable = evidence.filter((r) => known(r));

  const unwarranted: string[] = [];

  // Reference years are handled first and as whole tokens. Splitting "2023-24" into
  // 2023 and -24 would flag the year label as a stray number, and a period the evidence
  // does not cover is a real error worth naming in its own right.
  const claimPeriods = claim.match(PERIOD) ?? [];
  const covered = new Set(usable.flatMap((r) => resolve(r)?.periods ?? []));
  for (const p of claimPeriods) {
    if (!covered.has(p) && !unwarranted.includes(p)) unwarranted.push(p);
  }
  const withoutPeriods = claim.replace(PERIOD, " ");

  const tokens = withoutPeriods.match(NUMBER) ?? [];
  for (const t of tokens) {
    // Ordinals and small counts in prose ("the top 5", "one of 3 authorities") are not
    // claims about the data, so anything under 10 with no decimal point or percent sign
    // is left alone.
    const bare = t.replace(/[,%]/g, "");
    if (!t.includes("%") && !bare.includes(".") && Math.abs(Number(bare)) < 10) continue;
    if (!vouchedBy(t, usable) && !unwarranted.includes(t)) unwarranted.push(t);
  }

  const blockers: AppliedCaveat[] = [];
  const seen = new Set<string>();
  for (const ref of usable) {
    for (const c of resolve(ref)?.caveats ?? []) {
      if (c.severity !== "blocking") continue;
      const key = `${c.id}|${c.title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      blockers.push(c);
    }
  }

  return { unwarranted, blockers, unknownRefs };
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export class FindingError extends Error {
  constructor(message: string, readonly hint?: string) {
    super(message);
    this.name = "FindingError";
  }
}

export function draftFinding(args: {
  claim: string;
  evidence: string[];
  by: "agent" | "human";
}): Finding {
  const claim = args.claim.trim();
  if (claim.length < 12) {
    throw new FindingError(
      "A finding needs a claim written out in full.",
      "Write the sentence you would publish, not a label.",
    );
  }
  if (!args.evidence.length) {
    throw new FindingError(
      "A finding needs at least one reference.",
      "Every figure returned by query_figure, rank_areas, compare_change and lha_rate carries " +
        "a ref. Cite the refs that back this claim.",
    );
  }

  const check = checkWarrant(claim, args.evidence);
  if (check.unknownRefs.length) {
    throw new FindingError(
      `These references do not exist: ${check.unknownRefs.join(", ")}.`,
      "Cite only refs returned by a query in this session. References are minted when a " +
        "figure is fetched, so fetch the figure first.",
    );
  }

  const finding: Finding = {
    id: `find-${++counter}`,
    claim,
    evidence: args.evidence,
    status: "draft",
    unwarranted: check.unwarranted,
    blockers: check.blockers,
    createdBy: args.by,
    createdAt: Date.now(),
  };
  findings.push(finding);
  emit();
  return finding;
}

export function requestSignoff(id: string): Finding {
  const f = getFinding(id);
  if (!f) throw new FindingError(`No finding called "${id}".`);
  if (f.status === "signed") {
    throw new FindingError(`${id} is already signed.`);
  }

  const check = checkWarrant(f.claim, f.evidence);
  f.unwarranted = check.unwarranted;
  f.blockers = check.blockers;

  if (f.unwarranted.length) {
    emit();
    throw new FindingError(
      `${id} states ${f.unwarranted.length === 1 ? "a number" : "numbers"} nothing cited ` +
        `vouches for: ${f.unwarranted.join(", ")}.`,
      "Either cite the figure that produced the number, or rewrite the claim so it only " +
        "states figures you fetched. This is fixable without a human.",
    );
  }

  f.status = "awaiting-signoff";
  emit();
  return f;
}

/** Human only. Not exposed as a tool, by design. */
export function signFinding(id: string): Finding {
  const f = getFinding(id);
  if (!f) throw new FindingError(`No finding called "${id}".`);
  const check = checkWarrant(f.claim, f.evidence);
  if (check.unwarranted.length) {
    throw new FindingError(
      `${id} still states unwarranted numbers: ${check.unwarranted.join(", ")}.`,
    );
  }
  f.unwarranted = [];
  f.blockers = check.blockers;
  f.status = "signed";
  emit();
  return f;
}

/** Human only. Sends the finding back with a reason. */
export function returnFinding(id: string, note: string): Finding {
  const f = getFinding(id);
  if (!f) throw new FindingError(`No finding called "${id}".`);
  f.status = "returned";
  f.note = note;
  emit();
  return f;
}

export function editClaim(id: string, claim: string): Finding {
  const f = getFinding(id);
  if (!f) throw new FindingError(`No finding called "${id}".`);
  f.claim = claim;
  const check = checkWarrant(claim, f.evidence);
  f.unwarranted = check.unwarranted;
  f.blockers = check.blockers;
  if (f.status === "signed") f.status = "draft";
  emit();
  return f;
}

export function signedFindings(): Finding[] {
  return findings.filter((f) => f.status === "signed");
}

export function unsignedFindings(): Finding[] {
  return findings.filter((f) => f.status !== "signed");
}
