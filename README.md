# Caveat

**A statistics workbench where the tools carry the caveats, so an agent cannot state a figure the data does not support.**

Built for the [OpenAI WebMCP Challenge](https://webmcp.devpost.com/).
Live: **https://caveat.pages.dev** · Licence: MIT

---

## The problem, in one real example

The Ministry of Housing publishes statutory homelessness case flows for every local
authority in England. It also publishes, in Table F3 of the same release, the share of each
authority's duties that actually reached the statistics. That share runs from **35.4%**
(Newham) to 100%. Forty-two of 270 reporting authorities are below 85%.

So consider Hillingdon:

| | 2022-23 | 2023-24 |
|---|---|---|
| Households owed a duty | 2,118 | 1,965 |
| Reported coverage | 97.8% | 68.7% |

On the reported counts, Hillingdon **fell 7.2%**. Put both years on the same reporting
basis and it **rose 32.1%**. The sign flips. One of those sentences will mislead a reader,
and which one is right depends on a judgement nobody can make from the data alone.

An agent reading that table off a web page sees two numbers and a percentage. It does not
see the coverage unless the page happens to print it, it has no way to know the coverage
matters, and it will confidently tell you homelessness in Hillingdon fell.

That is not a model failure that better prompting fixes. It is a failure of what the page
told the agent.

## What Caveat does about it

Caveat exposes three published UK series to agents as **fourteen WebMCP tools** instead of
as a page to read. Three things follow from that:

1. **Every figure travels with its caveats.** `query_figure` does not return a number, it
   returns a number, a reference, and the qualifications the publisher attached to it, with
   this area's actual coverage written into the sentence.
2. **Tools grade their own output.** `rank_areas` returns `RELIABILITY: UNSOUND` and says
   which listed areas are understated and why. `compare_change` returns both bases and
   refuses to settle which one to publish on.
3. **A number in a claim must be vouched for.** `draft_finding` checks every figure written
   in the claim against the references cited. An unvouched number is marked *unwarranted*,
   and an unwarranted finding cannot be escalated or signed.

And one thing that does not follow:

4. **There is no signing tool.** An agent can draft and it can escalate. Signing is done by
   a person on the findings board. No amount of prompting gets past it, because the
   capability does not exist to be prompted into.

## A second trap, in current data

The flows tables mislead through coverage. The quarterly release, **January to March 2026,
published 13 August 2026**, misleads a different way: the publisher gives both a count and a
rate per thousand households, and a ranking by the count is close to a ranking by how many
households an authority contains.

| Rank by count | Households in TA | Rank by the publisher's rate |
|---|---|---|
| 1. Newham | 7,561 | 1 |
| 2. **Birmingham** | 5,229 | **32** |
| 3. Westminster | 5,019 | 2 |
| 8. **Croydon** | 3,241 | **13** |
| 9. **Tower Hamlets** | 3,096 | **11** |

Three of the top ten by count sit outside the top ten by rate. Both columns are true. They
are answers to different questions, and a reader shown only the left one will think they
were shown the right one.

`rank_areas` does not assert this in general. It computes it for the exact ranking you
asked for and names the areas that move.

## And the data itself has a shelf life

`check_release_currency` asks **gov.uk's content API, live from the page**, what the newest
release in the homelessness collection is, and compares it with what this workbench holds.
As of writing that is 103 publications, three of them newer than the annual flows tables
bundled here.

Staleness is a caveat like any other. When the call fails, because the network is gone or
gov.uk answers an error, the tool refuses in a way that tells the agent to say currency was
not verified rather than quietly implying it was.

The tool sets `untrustedContentHint`, because it returns text written by somebody else.

## The four things the submission asks about

### Why WebMCP fits

The unit of the problem is *a figure and what qualifies it*, and that pair cannot survive a
trip through the DOM. Rendering it as a table forces the qualification into a footnote, a
tooltip or a colour, all of which are invisible to an agent and half-visible to a person in
a hurry. A tool call is the first interface where the caveat can be part of the value
rather than decoration around it.

It also fits because the caveats are not general knowledge. "Reporting coverage in this
release ranges from 35% to 100% and a raw ranking is therefore invalid" is not something a
model can be expected to know. It is something the site knows, and WebMCP is the mechanism
by which the site can say it.

### How it improves the experience

For a person: the same figure, with the same qualifications, whether they clicked to it or
their agent fetched it. The interface and the tool layer call the same engine functions, so
there is no separate agent path that can drift.

For an agent: fewer wrong answers, and errors that are recoverable. A refusal here is a
sentence explaining what to do next, not a schema violation. Ask for `Hillingdonshire` and
you are told no such area exists and offered `Hillingdon` rather than quietly answered about
the wrong place.

### What human-agent collaboration it enables

The division of labour the data actually calls for. The agent does the part that is fast and
mechanical: fetching, cross-tabulating, ranking, checking coverage on 300 authorities. The
person does the part that is a judgement: which basis a change is published on, whether a
caveat has been stated fairly, whether the sentence is one they will stand behind.

The findings board is where that handover happens, and `request_signoff` is deliberately a
terminal move. The tool tells the agent to stop and wait.

### Implementation approach

Plain TypeScript and Vite, no framework. About 3,500 lines.

```
src/engine/     the query engine. One source of truth for every number.
  data.ts         load and index the bundled tables
  query.ts        queryFigure, rankAreas, compareVintages, lhaRate
  caveats.ts      turns the publisher's general statements into applied caveats
  provenance.ts   deterministic references and the ledger they resolve against
  findings.ts     the warranting check and the sign-off lifecycle
  audit.ts        every tool call, timed and measured
src/engine/ta.ts  the quarterly series and the count-versus-rate check
src/webmcp/     the tool layer
  tools.ts        14 tool definitions, browser-free so evals can run them
  register.ts     registration, argument validation, audit wrapping
  render.ts       result formatting inside Chrome's 1.5K output budget
src/ui/         the workbench, which calls the same engine functions
evals/          the eval suite
scripts/        build_data.py, which derives the JSON from the source spreadsheets
```

**API currency.** Registration targets `document.modelContext.registerTool(descriptor,
{ signal })`, falling back to `navigator.modelContext` for browsers that shipped before the
July 2026 move. Unregistration is via `AbortSignal`. The deprecated `provideContext()`,
`clearContext()` and `unregisterTool()` are not used.

**Works without a flag.** If no native API is present the page installs
[`@mcp-b/webmcp-polyfill`](https://www.npmjs.com/package/@mcp-b/webmcp-polyfill), so the
tools are registered and inspectable wherever you open the live URL. The status pill in the
header says which path was taken.

**Chrome's budgets are enforced, not hoped for.** Tool names ≤30 characters, parameter
descriptions ≤150, tool descriptions ≤500, output ≤1,500. All four are asserted in the eval
suite, including against a 30-row ranking.

**Annotations.** Every read and navigation tool sets `readOnlyHint: true`. `draft_finding`
accepts model-written prose and sets `untrustedContentHint: true`.

**Validation.** Arguments are validated in code rather than leaned on in the schema, so a
model gets a sentence it can act on. A number sent as a string and an array sent as a comma
list are both accepted, because refusing those is pedantry rather than safety.

## The tools

| Tool | Tier | What it does |
|---|---|---|
| `list_datasets` | read | Publishers, licences, reference years, coverage |
| `check_release_currency` | read | Live gov.uk check for a newer release |
| `list_areas` | read | Find the spelling the publisher uses |
| `describe_measure` | read | Definition, unit, rounding, standing caveats |
| `query_figure` | read | One figure, its reference and its caveats |
| `rank_areas` | read | A ranking that grades its own reliability |
| `compare_change` | read | Both bases, and whether they disagree |
| `lha_rate` | read | A housing allowance rate, freeze years flagged |
| `list_caveats` | read | Everything the publisher says about a dataset |
| `open_view` | navigate | Move the interface the person is watching |
| `focus_area` | navigate | Bring one area into view |
| `draft_finding` | write | A claim plus its evidence, warranting checked |
| `request_signoff` | write | Hand it to a person. Terminal. |
| `export_brief` | read | Signed findings only. Refuses otherwise. |

## Evals

Chrome publishes an [evals methodology](https://developer.chrome.com/docs/ai/webmcp/evals)
naming six ways an agent and a tool layer fail each other. This repo has a suite against
all six, plus the invariants the product exists to hold.

```
npm run evals             both suites
npm run evals:contract    deterministic, no model, no browser
npm run evals:selection   drives a model against the real tool layer
```

The contract suite runs in about 60 ms and needs nothing but Node.

| Failure mode | Cases | Suite |
|---|---|---|
| Poor output format | 3 | contract |
| Wrong arguments | 9 | contract |
| Runtime errors | 3 | contract |
| Incorrect sequencing | 5 | contract |
| Product invariant | 16 | contract |
| Wrong tool selection | 6 | selection |
| Incorrect sequencing (model-driven) | 4 | selection |

**36 of 36 contract cases passing.** The selection suite needs `OPENAI_API_KEY` and skips
with a message rather than silently reporting nothing, because a suite that pretends to have
run is worse than one that says it did not.

The evals earned their place during the build. They caught a real bug: area resolution was
accepting `Hillingdonshire` as `Hillingdon` through a prefix match, which is the exact
failure the product is built to prevent, sitting in the product.

Cases worth reading, because they encode the argument:

- `seq/no-sign-tool-exists` fails if anyone ever adds a signing tool.
- `seq/unwarranted-number-blocks-signoff` puts a fabricated number in a claim and asserts
  that escalation is refused.
- `seq/rounding-is-allowed` asserts the opposite: "about 296,000" for 295,510 passes,
  because analysts round and a check that forbids it would be useless.
- `caveat/ranking-grades-itself` asserts the grade and the row flags cannot disagree.
- `caveat/count-ranking-names-the-displaced` asserts the temporary accommodation ranking
  names Birmingham and where it sits on the rate, rather than warning in the abstract.
- `runtime/currency-degrades-honestly` passes whether or not the sandbox has network,
  because the point is that the failing path still tells the agent what to say.

## Tools against markup

Measured live in the app, on the Agent activity view, rather than asserted here. The task is
"rank the ten authorities with the most households owed a duty, and establish whether that
ranking is safe to publish". One tool call returns roughly 1,000 characters. The same ten
rows as markup is about five times that, and that is the generous case: it is the table
alone, with no page around it, and an agent would have to find it first.

The character count is the smaller half of the argument. Both carry the coverage figure,
because this page chooses to print it. Only the tool result carries the verdict that the
ranking is unsound. An agent reading markup gets the numbers and has to invent the
judgement.

## Data

Both datasets are Crown copyright, reproduced under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

- **Statutory homelessness case flows, England.** Ministry of Housing, Communities and Local
  Government. Accredited Official Statistics. Two releases: April 2022 to March 2024
  (published October 2024) and April 2023 to March 2025 (published 27 November 2025).
  [Source](https://www.gov.uk/government/collections/homelessness-statistics)
- **Statutory homelessness detailed local authority tables, January to March 2026.** Same
  publisher, first published 13 August 2026. Downloaded as `.ods` from
  [the release page](https://www.gov.uk/government/statistics/statutory-homelessness-in-england-january-to-march-2026)
  and converted to `.xlsx` for the build.
- **Local Housing Allowance rates by Broad Rental Market Area.** Valuation Office Agency and
  Department for Work and Pensions, 2012 onwards.
  [Source](https://www.gov.uk/government/collections/local-housing-allowance-lha-rates)

`scripts/build_data.py` derives `public/data/*.json` mechanically from the published
spreadsheets. Nothing is reshaped, nothing is imputed, and suppressed cells stay suppressed
rather than becoming zero. Re-run with `npm run data`.

## Running it

```bash
npm install
npm run data     # optional, regenerates the JSON from the spreadsheets
npm run dev
npm run evals
npm run build
```

## Where the tools work

- **ChatGPT desktop app**, in its built-in browser, on a model that supports site tools.
  Open the page, then check **Site tools** in the address bar.
- **Chrome 149 or later** with WebMCP enabled. The tools also appear under
  **Application → WebMCP** in DevTools, where each can be run by hand.
- **Anywhere else**, the polyfill installs the API, so the tools are registered and readable
  even with no agent present to call them.

The header pill says which of these you have.

## Attribution

Built with Claude. The WebMCP work in this repository was written after 25 August 2026;
there is no prior work in it.
