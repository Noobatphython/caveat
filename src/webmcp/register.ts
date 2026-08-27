// Registration with the browser.
//
// The spec moved modelContext from navigator to document in July 2026 and replaced the
// bulk provideContext call with registerTool. Both locations are checked here so the page
// works on a browser that shipped before the move, and the polyfill supplies the API
// where the browser has none, which is what lets a judge open the live URL without
// setting a flag.
//
// Every registration goes through one wrapper, so nothing reaches an agent without being
// timed, measured, and written to the audit trail.

import { appendAudit } from "../engine/audit.js";
import { TOOLS, describeError, isRefusal, type ToolSpec } from "./tools.js";
import { OUTPUT_BUDGET, clip } from "./render.js";

export interface RegistrationReport {
  supported: boolean;
  source: "native-document" | "native-navigator" | "polyfill" | "none";
  registered: string[];
  failed: { name: string; reason: string }[];
}

type ModelContextLike = {
  registerTool(tool: Record<string, unknown>, options?: Record<string, unknown>): Promise<void>;
  getTools?(): Promise<unknown[]>;
};

function nativeContext(): { mc: ModelContextLike; source: RegistrationReport["source"] } | null {
  if (typeof document === "undefined") return null;
  const onDoc = (document as any).modelContext;
  if (onDoc?.registerTool) return { mc: onDoc, source: "native-document" };
  const onNav = typeof navigator !== "undefined" ? (navigator as any).modelContext : undefined;
  if (onNav?.registerTool) return { mc: onNav, source: "native-navigator" };
  return null;
}

let controller: AbortController | null = null;

export async function registerTools(): Promise<RegistrationReport> {
  // Registration happens in the browser only. Guarded because document is undefined
  // during any server render and the page would throw before it painted.
  if (typeof document === "undefined") {
    return { supported: false, source: "none", registered: [], failed: [] };
  }

  let found = nativeContext();
  let source: RegistrationReport["source"] = found?.source ?? "none";

  if (!found) {
    try {
      const { initializeWebMCPPolyfill } = await import("@mcp-b/webmcp-polyfill");
      initializeWebMCPPolyfill();
      found = nativeContext();
      source = found ? "polyfill" : "none";
    } catch {
      source = "none";
    }
  }

  if (!found) {
    return { supported: false, source: "none", registered: [], failed: [] };
  }

  controller?.abort();
  controller = new AbortController();

  const registered: string[] = [];
  const failed: { name: string; reason: string }[] = [];

  for (const spec of TOOLS) {
    try {
      await found.mc.registerTool(
        {
          name: spec.name,
          title: spec.title,
          description: spec.description,
          inputSchema: spec.inputSchema,
          annotations: {
            readOnlyHint: spec.readOnly,
            untrustedContentHint: spec.untrustedContent ?? false,
          },
          execute: makeExecute(spec),
        },
        { signal: controller.signal },
      );
      registered.push(spec.name);
    } catch (err) {
      failed.push({ name: spec.name, reason: describeError(err) });
    }
  }

  return { supported: true, source, registered, failed };
}

export function unregisterTools(): void {
  controller?.abort();
  controller = null;
}

/**
 * One wrapper around every tool. It times the call, records it, keeps the output inside
 * the character budget, and turns a thrown refusal into text the agent can act on rather
 * than an opaque failure.
 */
function makeExecute(spec: ToolSpec) {
  return async (input: Record<string, unknown>, options?: { signal?: AbortSignal }) => {
    const started = performance.now();
    const signal = options?.signal ?? new AbortController().signal;

    try {
      signal.throwIfAborted?.();
      const result = await spec.run(input ?? {}, signal);
      const body = clip(result.content.map((c) => c.text).join("\n"), OUTPUT_BUDGET);
      appendAudit({
        tool: spec.name,
        kind: spec.kind,
        args: (input ?? {}) as Record<string, unknown>,
        outcome: "ok",
        summary: firstLine(body),
        ms: Math.round(performance.now() - started),
        chars: body.length,
      });
      return { content: [{ type: "text", text: body }] };
    } catch (err) {
      if (signal.aborted) {
        appendAudit({
          tool: spec.name,
          kind: spec.kind,
          args: (input ?? {}) as Record<string, unknown>,
          outcome: "error",
          summary: "cancelled",
          ms: Math.round(performance.now() - started),
          chars: 0,
        });
        throw err;
      }
      const message = describeError(err);
      const refused = isRefusal(err);
      appendAudit({
        tool: spec.name,
        kind: refused ? "refused" : spec.kind,
        args: (input ?? {}) as Record<string, unknown>,
        outcome: refused ? "refused" : "error",
        summary: firstLine(message),
        ms: Math.round(performance.now() - started),
        chars: message.length,
      });
      // Returned rather than thrown: a refusal is information the agent should read and
      // act on, and a thrown error tends to be reported to the user as a broken tool.
      return {
        content: [{ type: "text", text: clip(`${refused ? "REFUSED" : "ERROR"}: ${message}`) }],
      };
    }
  };
}

function firstLine(s: string): string {
  const line = s.split("\n").find((l) => l.trim().length) ?? "";
  return line.length > 120 ? `${line.slice(0, 117)}...` : line;
}
