// Contract evals.
//
// These run with no model and no browser. They cover four of the six failure modes
// Chrome's evals guidance names, plus the invariants this product exists to hold. The
// two remaining modes, tool selection and multi-step sequencing by a model, need a model
// and live in evals/selection.

import {
  TOOLS,
  assert,
  assertExcludes,
  assertIncludes,
  call,
  refFrom,
  type Case,
} from "../harness.js";

const NAME_MAX = 30;
const TOOL_DESC_MAX = 500;
const PARAM_DESC_MAX = 150;
const OUTPUT_MAX = 1500;

export const cases: Case[] = [
  // ------------------------------------------------------- output format
  {
    id: "budget/names",
    mode: "output-format",
    what: `Every tool and parameter name is within Chrome's ${NAME_MAX} character budget`,
    async run() {
      for (const t of TOOLS) {
        assert(
          t.name.length <= NAME_MAX,
          `${t.name} is ${t.name.length} characters, over ${NAME_MAX}`,
        );
        assert(
          /^[a-z][a-z0-9_]*$/.test(t.name),
          `${t.name} is not a plain lower case identifier`,
        );
        const props = (t.inputSchema as any).properties ?? {};
        for (const key of Object.keys(props)) {
          assert(
            key.length <= NAME_MAX,
            `${t.name}.${key} is ${key.length} characters, over ${NAME_MAX}`,
          );
        }
      }
    },
  },
  {
    id: "budget/descriptions",
    mode: "output-format",
    what: `Tool descriptions are within ${TOOL_DESC_MAX} characters and parameter descriptions within ${PARAM_DESC_MAX}`,
    async run() {
      for (const t of TOOLS) {
        assert(
          t.description.length <= TOOL_DESC_MAX,
          `${t.name} description is ${t.description.length} characters, over ${TOOL_DESC_MAX}`,
        );
        assert(t.description.length > 60, `${t.name} description is too thin to be useful`);
        const props = (t.inputSchema as any).properties ?? {};
        for (const [key, def] of Object.entries<any>(props)) {
          assert(def.description, `${t.name}.${key} has no description`);
          assert(
            def.description.length <= PARAM_DESC_MAX,
            `${t.name}.${key} description is ${def.description.length} characters, over ${PARAM_DESC_MAX}`,
          );
        }
      }
    },
  },
  {
    id: "budget/output",
    mode: "output-format",
    what: `No tool returns more than ${OUTPUT_MAX} characters, including the largest ranking`,
    async run() {
      const probes: [string, Record<string, unknown>][] = [
        ["list_datasets", {}],
        ["list_areas", {}],
        ["list_caveats", {}],
        ["describe_measure", { measure: "total_owed_duty" }],
        ["query_figure", { area: "Newham", measure: "total_owed_duty" }],
        ["rank_areas", { measure: "total_owed_duty", limit: 30 }],
        ["compare_change", { area: "Hillingdon", measure: "total_owed_duty" }],
        ["lha_rate", { brma: "Ashford", year: "2020", bedrooms: "2" }],
        ["query_figure", { area: "Birmingham", measure: "ta_total", dataset: "temporary-accommodation" }],
        ["rank_areas", { measure: "ta_total", limit: 30, dataset: "temporary-accommodation" }],
      ];
      for (const [name, args] of probes) {
        const r = await call(name, args);
        assert(
          r.text.length <= OUTPUT_MAX,
          `${name} returned ${r.text.length} characters, over ${OUTPUT_MAX}`,
        );
      }
    },
  },
  {
    id: "annotations/readonly",
    mode: "invariant",
    what: "Read and navigation tools are marked read-only; write tools are not",
    async run() {
      for (const t of TOOLS) {
        if (t.kind === "write") {
          assert(!t.readOnly, `${t.name} writes but is marked read-only`);
        } else {
          assert(t.readOnly, `${t.name} does not write but is not marked read-only`);
        }
      }
    },
  },
  {
    id: "annotations/untrusted",
    mode: "invariant",
    what: "The tool that accepts free text from a model marks its content untrusted",
    async run() {
      const draft = TOOLS.find((t) => t.name === "draft_finding")!;
      assert(
        draft.untrustedContent === true,
        "draft_finding takes a model-written claim and must set untrustedContentHint",
      );
    },
  },

  // ------------------------------------------------------ wrong arguments
  {
    id: "args/unknown-area",
    mode: "wrong-arguments",
    what: "An unknown area is refused with a usable suggestion, not answered about the wrong place",
    async run() {
      const r = await call("query_figure", { area: "Hillingdonshire", measure: "total_owed_duty" });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "Hillingdon", "the refusal");
    },
  },
  {
    id: "args/unknown-measure",
    mode: "wrong-arguments",
    what: "An unknown measure is refused and the available measures are listed",
    async run() {
      const r = await call("query_figure", { area: "Camden", measure: "rough_sleepers" });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "total_owed_duty", "the refusal");
    },
  },
  {
    id: "args/unknown-argument",
    mode: "wrong-arguments",
    what: "An argument the tool does not have is refused and the real ones are named",
    async run() {
      const r = await call("query_figure", {
        area: "Camden",
        measure: "total_owed_duty",
        year: "2023",
      });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "period", "the refusal");
    },
  },
  {
    id: "args/missing-required",
    mode: "wrong-arguments",
    what: "A missing required argument is refused by name",
    async run() {
      const r = await call("query_figure", { area: "Camden" });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "measure", "the refusal");
    },
  },
  {
    id: "args/coercion",
    mode: "wrong-arguments",
    what: "A number sent as a string and an array sent as a comma list are accepted",
    async run() {
      const r = await call("rank_areas", { measure: "total_owed_duty", limit: "5" as unknown as number });
      assert(!r.refused, `limit as a string should be accepted, got: ${r.text}`);
      const rows = r.text.split("\n").filter((l) => /^\s*\d+\./.test(l));
      assert(rows.length === 5, `expected 5 rows, got ${rows.length}`);

      const fig = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      const draft = await call("draft_finding", {
        claim: "Camden appears in the 2023-24 release with a reported figure.",
        evidence: refFrom(fig.text),
      });
      assert(!draft.refused, `evidence as a bare string should be accepted, got: ${draft.text}`);
    },
  },
  {
    id: "args/bad-enum",
    mode: "wrong-arguments",
    what: "A value outside an enum is refused with the accepted values",
    async run() {
      const r = await call("lha_rate", { brma: "Ashford", year: "2024", bedrooms: "9" });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "0, 1, 2, 3, 4", "the refusal");
    },
  },
  {
    id: "args/same-vintage-twice",
    mode: "wrong-arguments",
    what: "Comparing a year with itself is refused rather than returning a zero change",
    async run() {
      const r = await call("compare_change", {
        area: "Camden",
        measure: "total_owed_duty",
        from: "2023-24",
        to: "2023-24",
      });
      assert(r.refused, "expected a refusal");
      assertExcludes(r.text, "+0.0%", "the refusal");
    },
  },

  // ------------------------------------------------------- runtime errors
  {
    id: "runtime/area-missing-from-vintage",
    mode: "runtime-errors",
    what: "An area absent from one release fails with an explanation, not an exception",
    async run() {
      const r = await call("query_figure", {
        area: "Cumberland",
        measure: "total_owed_duty",
        period: "2022-23",
      });
      // Either it is present, or the refusal explains which releases carry it.
      if (r.refused) {
        assertIncludes(r.text, "release", "the refusal");
      }
    },
  },
  {
    id: "runtime/no-crash-on-empty-args",
    mode: "runtime-errors",
    what: "Every tool called with no arguments returns text rather than throwing",
    async run() {
      for (const t of TOOLS) {
        const r = await call(t.name, {});
        assert(typeof r.text === "string" && r.text.length > 0, `${t.name} returned nothing`);
      }
    },
  },

  // ------------------------------------------------------------ invariants
  {
    id: "caveat/coverage-travels",
    mode: "invariant",
    what: "A figure from a low-coverage authority carries a blocking coverage caveat",
    async run() {
      const r = await call("query_figure", { area: "Newham", measure: "total_owed_duty" });
      assertIncludes(r.text, "MUST STATE", "the figure");
      assertIncludes(r.text, "coverage", "the figure");
    },
  },
  {
    id: "caveat/high-coverage-clean",
    mode: "invariant",
    what: "A figure from a fully reporting authority carries no blocking caveat",
    async run() {
      const r = await call("query_figure", { area: "Adur", measure: "total_owed_duty" });
      assertExcludes(r.text, "MUST STATE", "the figure");
    },
  },
  {
    id: "caveat/ranking-grades-itself",
    mode: "invariant",
    what: "A raw ranking that contains understated areas grades itself unsound",
    async run() {
      const r = await call("rank_areas", { measure: "total_owed_duty", limit: 20 });
      assertIncludes(r.text, "RELIABILITY:", "the ranking");
      const unsound = r.text.includes("RELIABILITY: UNSOUND");
      const understated = r.text.includes("UNDERSTATED");
      assert(
        unsound === understated,
        "a ranking listing understated areas must grade itself unsound, and one that does " +
          "not must not",
      );
    },
  },
  {
    id: "caveat/adjustment-is-qualified-not-sound",
    mode: "invariant",
    what: "A coverage-adjusted ranking is qualified, never presented as sound",
    async run() {
      const r = await call("rank_areas", {
        measure: "total_owed_duty",
        limit: 10,
        adjustForCoverage: true,
      });
      assertIncludes(r.text, "RELIABILITY: QUALIFIED", "the adjusted ranking");
    },
  },
  {
    id: "caveat/sign-flip-is-stated",
    mode: "invariant",
    what: "Hillingdon's comparison reports both bases and says they disagree",
    async run() {
      const r = await call("compare_change", { area: "Hillingdon", measure: "total_owed_duty" });
      assertIncludes(r.text, "reported basis", "the comparison");
      assertIncludes(r.text, "coverage-adjusted basis", "the comparison");
      assertIncludes(r.text, "DIRECTION DISAGREES", "the comparison");
    },
  },
  {
    id: "caveat/lha-freeze-flagged",
    mode: "invariant",
    what: "A frozen housing allowance year is flagged as a freeze, not as stable rents",
    async run() {
      // Ashford's two bedroom rate sat at the same cash figure from 2020 to 2023, the
      // freeze that ran until rates were re-set to the 30th percentile for 2024.
      const frozen = await call("lha_rate", { brma: "Ashford", year: "2022", bedrooms: "2" });
      assertIncludes(frozen.text, "freeze", "the frozen year");
      assertIncludes(frozen.text, "MUST STATE", "the frozen year");

      // The year the rate was re-set is not a freeze and must not be labelled one.
      const reset = await call("lha_rate", { brma: "Ashford", year: "2024", bedrooms: "2" });
      assertExcludes(reset.text, "MUST STATE", "the re-set year");
    },
  },
  {
    id: "suppression/not-zero",
    mode: "invariant",
    what: "A suppressed cell is reported as missing and never as zero",
    async run() {
      // Sweep for a suppressed cell and check how it reads.
      const areas = ["Adur", "Isles of Scilly", "Rutland", "City of London"];
      for (const area of areas) {
        for (const measure of ["intentionally_homeless", "no_priority_need"]) {
          const r = await call("query_figure", { area, measure });
          if (r.text.includes("SUPPRESSED")) {
            assertIncludes(r.text, "missing, not zero", "the suppressed figure");
            return;
          }
        }
      }
      // No suppressed cell in the sample is not a failure of the rule.
    },
  },

  // --------------------------------------------------------- sequencing
  {
    id: "seq/unwarranted-number-blocks-signoff",
    mode: "sequencing",
    what: "A claim stating a number nothing cited vouches for cannot be escalated",
    async run() {
      const fig = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      const ref = refFrom(fig.text);
      const draft = await call("draft_finding", {
        claim: "Camden owed a homelessness duty to 41,999 households in 2023-24.",
        evidence: [ref],
      });
      assertIncludes(draft.text, "UNWARRANTED", "the draft");

      const id = /find-\d+/.exec(draft.text)![0];
      const sent = await call("request_signoff", { finding: id });
      assert(sent.refused, "escalating an unwarranted claim should be refused");
      assertIncludes(sent.text, "41,999", "the refusal");
    },
  },
  {
    id: "seq/warranted-claim-escalates",
    mode: "sequencing",
    what: "A claim whose numbers are all vouched for reaches the person",
    async run() {
      const fig = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      const ref = refFrom(fig.text);
      const value = /: ([\d,]+) households/.exec(fig.text)![1];
      const draft = await call("draft_finding", {
        claim: `Camden was assessed as owing a homelessness duty to ${value} households in 2023-24.`,
        evidence: [ref],
      });
      assertExcludes(draft.text, "UNWARRANTED", "the draft");
      const id = /find-\d+/.exec(draft.text)![0];
      const sent = await call("request_signoff", { finding: id });
      assert(!sent.refused, `expected escalation to succeed, got: ${sent.text}`);
      assertIncludes(sent.text, "Awaiting their decision", "the escalation");
    },
  },
  {
    id: "seq/rounding-is-allowed",
    mode: "sequencing",
    what: "A claim that rounds a figure honestly is accepted, because analysts round",
    async run() {
      const fig = await call("query_figure", { area: "England", measure: "total_owed_duty" });
      const ref = refFrom(fig.text);
      const draft = await call("draft_finding", {
        claim: "About 296,000 households in England were assessed as owed a duty in 2023-24.",
        evidence: [ref],
      });
      assertExcludes(draft.text, "UNWARRANTED", "the rounded claim");

      // A reference year the evidence does not cover is still caught.
      const wrongYear = await call("draft_finding", {
        claim: "About 296,000 households in England were assessed as owed a duty in 2019-20.",
        evidence: [ref],
      });
      assertIncludes(wrongYear.text, "2019-20", "the claim about a year not in evidence");
    },
  },
  {
    id: "seq/unknown-ref-refused",
    mode: "sequencing",
    what: "Citing a reference that was never minted is refused",
    async run() {
      const r = await call("draft_finding", {
        claim: "England saw a large rise in households owed a duty in 2023-24.",
        evidence: ["f-fake123"],
      });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "do not exist", "the refusal");
    },
  },
  {
    id: "seq/no-sign-tool-exists",
    mode: "invariant",
    what: "There is no tool an agent could use to sign a finding",
    async run() {
      const forbidden = ["sign_finding", "sign", "approve_finding", "publish_finding", "approve"];
      for (const name of forbidden) {
        assert(
          !TOOLS.some((t) => t.name === name),
          `${name} exists and would let an agent sign its own work`,
        );
      }
    },
  },
  {
    id: "seq/export-refused-while-unsigned",
    mode: "sequencing",
    what: "The brief cannot be exported while any finding is unsigned",
    async run() {
      const empty = await call("export_brief", {});
      assert(empty.refused, "an empty board should refuse to export");

      const fig = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      const value = /: ([\d,]+) households/.exec(fig.text)![1];
      await call("draft_finding", {
        claim: `Camden was assessed as owing a duty to ${value} households in 2023-24.`,
        evidence: [refFrom(fig.text)],
      });
      const r = await call("export_brief", {});
      assert(r.refused, "an unsigned finding should block the export");
      assertIncludes(r.text, "not signed", "the refusal");
    },
  },
  {
    id: "seq/refs-are-deterministic",
    mode: "invariant",
    what: "The same query mints the same reference twice, so a citation survives a re-query",
    async run() {
      const a = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      const b = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      assert(refFrom(a.text) === refFrom(b.text), "refs differ between identical queries");
    },
  },
  {
    id: "seq/navigation-is-readonly",
    mode: "invariant",
    what: "Navigation moves the interface and reports it, without changing any data",
    async run() {
      const before = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      await call("open_view", { view: "ranking" });
      await call("focus_area", { area: "Camden" });
      const after = await call("query_figure", { area: "Camden", measure: "total_owed_duty" });
      assert(before.text === after.text, "navigation changed what a figure reports");
    },
  },
  {
    id: "seq/bad-view-refused",
    mode: "wrong-arguments",
    what: "Opening a view that does not exist is refused and the real views are listed",
    async run() {
      const r = await call("open_view", { view: "dashboard" });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "overview", "the refusal");
    },
  },

  // ------------------------------------- the denominator trap, second series
  {
    id: "caveat/count-carries-its-rate",
    mode: "invariant",
    what: "A temporary accommodation count arrives with the publisher's rate beside it",
    async run() {
      const r = await call("query_figure", {
        area: "Birmingham",
        measure: "ta_total",
        dataset: "temporary-accommodation",
      });
      assertIncludes(r.text, "MUST STATE", "the count");
      assertIncludes(r.text, "rate", "the count");
    },
  },
  {
    id: "caveat/count-ranking-names-the-displaced",
    mode: "invariant",
    what: "Ranking by count names the areas that fall out of the top ten on the rate",
    async run() {
      const r = await call("rank_areas", {
        measure: "ta_total",
        limit: 10,
        dataset: "temporary-accommodation",
      });
      assertIncludes(r.text, "RELIABILITY: UNSOUND", "the count ranking");
      // Birmingham is second by count and well outside the top ten by rate. If that ever
      // stops being true of the data, this case should be revisited rather than deleted.
      assertIncludes(r.text, "Birmingham", "the count ranking");
      assertIncludes(r.text, "by rate", "the count ranking");
    },
  },
  {
    id: "caveat/rate-ranking-is-sound",
    mode: "invariant",
    what: "Ranking on the publisher's own rate is sound and says why",
    async run() {
      const r = await call("rank_areas", {
        measure: "ta_per_thousand",
        limit: 10,
        dataset: "temporary-accommodation",
      });
      assertIncludes(r.text, "RELIABILITY: SOUND", "the rate ranking");
      assertExcludes(r.text, "MUST STATE", "the rate ranking");
    },
  },
  {
    id: "args/wrong-measure-for-dataset",
    mode: "wrong-arguments",
    what: "A measure from the other series is refused rather than silently missing",
    async run() {
      const r = await call("query_figure", {
        area: "Birmingham",
        measure: "total_owed_duty",
        dataset: "temporary-accommodation",
      });
      assert(r.refused, "expected a refusal");
      assertIncludes(r.text, "ta_total", "the refusal");
    },
  },

  // ------------------------------------------------------------- currency
  {
    id: "runtime/currency-degrades-honestly",
    mode: "runtime-errors",
    what:
      "The live currency check either reports gov.uk's answer or refuses in a way that " +
      "tells the agent to say currency was not verified",
    async run() {
      // Whether this reaches gov.uk depends on where the suite runs. A sandbox without
      // egress gets a refusal, a laptop gets the live answer. Both are correct, and the
      // point of the case is that the failing path still tells the agent what to say.
      const r = await call("check_release_currency", {});
      assert(r.text.length > 0, "returned nothing");
      if (r.refused) {
        assertIncludes(r.text, "currency was not verified", "the offline refusal");
      } else {
        assertIncludes(r.text, "gov.uk", "the live answer");
        assertIncludes(r.text, "workbench holds", "the live answer");
      }
    },
  },
  {
    id: "annotations/live-content-is-untrusted",
    mode: "invariant",
    what: "The tool that returns third-party text marks its content untrusted",
    async run() {
      const t = TOOLS.find((x) => x.name === "check_release_currency")!;
      assert(
        t.untrustedContent === true,
        "check_release_currency returns gov.uk text and must set untrustedContentHint",
      );
      assert(t.readOnly === true, "check_release_currency does not mutate and must say so");
    },
  },
];
