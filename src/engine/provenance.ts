// Provenance.
//
// Every number the engine hands out is minted with a short, deterministic reference.
// The same query always mints the same reference, so an agent can cite a figure it
// fetched earlier without fetching it again, and an eval can assert an exact string.
//
// The ledger is what makes a claim checkable. draft_finding accepts only references that
// exist here, and the warranting check compares every number written in a claim against
// the values those references vouch for.

import type { AppliedCaveat } from "../types.js";

export interface LedgerEntry {
  ref: string;
  kind: "figure" | "ranking" | "comparison" | "lha";
  /** Human-readable description of what this reference stands for. */
  label: string;
  area: string;
  period: string;
  dataset: string;
  /** Every numeric value this reference vouches for. */
  vouches: number[];
  /** Years or vintage ids this reference legitimately speaks about. */
  periods: string[];
  caveats: AppliedCaveat[];
}

const ledger = new Map<string, LedgerEntry>();

/** FNV-1a, 32 bit. Small, stable, and good enough to key a lookup table. */
function hash(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, "0").slice(-7);
}

export function mintRef(prefix: "f" | "r" | "c", descriptor: unknown): string {
  return `${prefix}-${hash(JSON.stringify(descriptor))}`;
}

export function record(entry: LedgerEntry): LedgerEntry {
  ledger.set(entry.ref, entry);
  return entry;
}

export function resolve(ref: string): LedgerEntry | undefined {
  return ledger.get(ref);
}

export function known(ref: string): boolean {
  return ledger.has(ref);
}

export function entries(): LedgerEntry[] {
  return [...ledger.values()];
}

export function ledgerSize(): number {
  return ledger.size;
}

export function clearLedger(): void {
  ledger.clear();
}
