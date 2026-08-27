// The audit trail.
//
// Netlify's agent experience work names observability as a pillar: agent actions should
// be distinctly logged and auditable. Every tool call in Caveat passes through here, and
// the log is on screen while the agent works rather than buried in a console.
//
// The log also carries the numbers for the comparison panel: characters returned and
// milliseconds taken, so the cost of doing a task through tools can be set against the
// cost of doing it by reading the page.

import type { AuditEntry, AuditKind } from "../types.js";

const log: AuditEntry[] = [];
let seq = 0;
const listeners = new Set<() => void>();

export function onAuditChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function auditLog(): AuditEntry[] {
  return [...log];
}

export function clearAudit(): void {
  log.length = 0;
  seq = 0;
  for (const fn of listeners) fn();
}

export function appendAudit(entry: Omit<AuditEntry, "seq" | "at">): AuditEntry {
  const full: AuditEntry = { ...entry, seq: ++seq, at: Date.now() };
  log.push(full);
  for (const fn of listeners) fn();
  return full;
}

export function auditTotals(): {
  calls: number;
  chars: number;
  ms: number;
  refused: number;
  byKind: Record<AuditKind, number>;
} {
  const byKind: Record<AuditKind, number> = { read: 0, navigate: 0, write: 0, refused: 0 };
  let chars = 0;
  let ms = 0;
  let refused = 0;
  for (const e of log) {
    byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    chars += e.chars;
    ms += e.ms;
    if (e.outcome === "refused") refused++;
  }
  return { calls: log.length, chars, ms, refused, byKind };
}

/**
 * A rough token count. Four characters to a token is the usual working estimate for
 * English prose and is close enough to compare two transcripts of the same task.
 */
export function estimateTokens(chars: number): number {
  return Math.round(chars / 4);
}
