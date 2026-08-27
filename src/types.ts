// Shared types. The engine, the UI and the WebMCP tool layer all speak these.

export type Severity = "blocking" | "advisory";

export interface Area {
  code: string;
  name: string;
  type: "country" | "region" | "local-authority" | "brma";
}

export interface Measure {
  id: string;
  label: string;
  short: string;
  definition: string;
  stage: string;
}

export interface VintageMeta {
  id: string;
  reference_year: string;
  published: string;
  release: string;
}

export interface Vintage {
  meta: VintageMeta;
  values: Record<string, Record<string, number>>;
  coverage: Record<string, number | null>;
  omissions: Record<string, {
    reported: number | null;
    included: number | null;
    prevention_omitted: number | null;
    relief_omitted: number | null;
  }>;
  household_categories: string[];
}

export interface HomelessnessDataset {
  id: "homelessness";
  title: string;
  publisher: string;
  licence: string;
  url: string;
  accreditation: string;
  unit: string;
  rounding: number;
  geography: string;
  areas: Area[];
  measures: Measure[];
  vintages: Record<string, Vintage>;
}

export interface LhaDataset {
  id: "lha";
  title: string;
  publisher: string;
  licence: string;
  url: string;
  accreditation: string;
  unit: string;
  rounding: number;
  geography: string;
  years: string[];
  bedroom_categories: { id: string; label: string }[];
  areas: Area[];
  values: Record<string, Record<string, Record<string, number>>>;
}

export interface CaveatRule {
  id: string;
  kind: "coverage" | "comparability" | "basis" | "precision";
  severity: Severity;
  dataset: string;
  title: string;
  body: string;
  source: string;
  threshold?: number;
  grain?: number;
  changes?: { was: string; now: string }[];
}

/** A caveat as it attaches to a specific figure, with the numbers filled in. */
export interface AppliedCaveat {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  source: string;
}

/** Every figure the engine hands out carries one of these. */
export interface Figure {
  /** Deterministic provenance id. Same query, same id, every time. */
  ref: string;
  value: number | null;
  unit: string;
  label: string;
  area: string;
  areaCode: string;
  period: string;
  dataset: string;
  caveats: AppliedCaveat[];
  /** null when the source suppresses or omits the cell, never coerced to zero. */
  suppressed: boolean;
}

export interface RankedRow {
  rank: number;
  area: string;
  areaCode: string;
  value: number;
  coverage: number | null;
  /** true when this row's coverage is too low for the ranking to place it fairly. */
  understated: boolean;
}

export interface Ranking {
  ref: string;
  measure: string;
  period: string;
  rows: RankedRow[];
  reliability: "sound" | "qualified" | "unsound";
  reliabilityReason: string;
  caveats: AppliedCaveat[];
  excludedCount: number;
}

export type FindingStatus = "draft" | "awaiting-signoff" | "signed" | "returned";

export interface Finding {
  id: string;
  claim: string;
  evidence: string[];
  status: FindingStatus;
  /** Numbers written in the claim that no cited figure supports. */
  unwarranted: string[];
  /** Blocking caveats inherited from the cited figures. */
  blockers: AppliedCaveat[];
  createdBy: "agent" | "human";
  createdAt: number;
  note?: string;
}

export type AuditKind = "read" | "navigate" | "write" | "refused";

export interface AuditEntry {
  seq: number;
  at: number;
  tool: string;
  kind: AuditKind;
  args: Record<string, unknown>;
  outcome: "ok" | "refused" | "error";
  summary: string;
  ms: number;
  chars: number;
}
