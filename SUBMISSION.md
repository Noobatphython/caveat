# Devpost submission text

Paste the section below into the Devpost description field. The four headings are the four
things the submission form asks for, in its own words.

**Project name:** Caveat
**Tagline:** A statistics workbench where the tools carry the caveats, so an agent cannot state a figure the data does not support.
**Live URL:** https://caveat.pages.dev
**Repository:** https://github.com/Noobatphython/caveat (MIT)
**Built with:** TypeScript, Vite, WebMCP (`document.modelContext`), `@mcp-b/webmcp-polyfill`, the gov.uk content API, Cloudflare Pages, Python for the data build

---

## The problem

The Ministry of Housing publishes statutory homelessness case flows for every local
authority in England. In Table F3 of the same release it also publishes the share of each
authority's duties that actually reached the statistics. That share runs from 35.4% to 100%.
Forty-two of 270 reporting authorities are below 85%.

Take Hillingdon. Households owed a homelessness duty: 2,118 in 2022-23, 1,965 in 2023-24.
On those counts it fell 7.2%. But Hillingdon's reporting coverage went from 97.8% to 68.7%
between the two releases. Put both years on the same reporting basis and it rose 32.1%.

The sign flips. One of those sentences will mislead a reader, and which one is right is a
judgement nobody can make from the data alone.

An agent reading that table off a web page sees two numbers and computes a percentage. It
does not see the coverage, it has no way to know the coverage matters, and it will
confidently tell you homelessness in Hillingdon fell. That is not a model failure better
prompting fixes. It is a failure of what the page told the agent.

## A second trap, in this month's data

The quarterly release for January to March 2026, published on 13 August, carries a different
failure. The publisher gives both a count of households in temporary accommodation and a
rate per thousand households in the area. Birmingham is second in England by the count and
thirty-second by the rate. Three of the top ten by count sit outside the top ten by rate.

Both columns are true. They answer different questions, and a reader shown only the count
will think they were shown the rate. `rank_areas` computes that divergence for the exact
ranking asked for and names the authorities that move, rather than warning in general.

There is also `check_release_currency`, which asks gov.uk's content API live, from the page,
what the newest release is and compares it with what the workbench holds. Staleness is a
caveat like any other. When that call fails the tool refuses in a way that tells the agent
to say currency was not verified, rather than quietly implying it was.

## Why WebMCP fits

The unit of this problem is a figure and the thing that qualifies it, and that pair cannot
survive a trip through the DOM. Render it as a table and the qualification becomes a
footnote, a tooltip or a shade of red, all invisible to an agent and half-visible to a
person in a hurry. A tool call is the first interface where the caveat can be part of the
value rather than decoration around it.

It fits for a second reason. These caveats are not general knowledge. "Reporting coverage
in this release ranges from 35% to 100%, so a ranking by raw count is invalid" is not
something a model can be expected to know. It is something the site knows. WebMCP is the
mechanism by which the site can say it, at the moment it matters, inside the answer.

## How it improves the user experience

For the person: the same figure, with the same qualifications, whether they clicked to it or
their agent fetched it. The interface and the tool layer call the same engine functions.
There is no separate agent path that can drift, and a human and an agent are never told
different things about the same number.

For the agent: fewer wrong answers, and errors it can recover from. Every refusal is a
sentence explaining what to do next. Ask for "Hillingdonshire" and you are told no such area
exists and offered "Hillingdon", rather than quietly answered about the wrong place. Ask
`rank_areas` for a league table and you get `RELIABILITY: UNSOUND`, which areas are
understated, and the argument to re-run with `adjustForCoverage`.

For both: the agent activity rail. Every tool call is on screen while it happens, with its
arguments, what came back, how long it took and how many characters it cost. Nothing an
agent does in this workbench is invisible to the person sitting at it.

## What human-agent collaboration it enables

The division of labour the data actually calls for.

The agent does the fast mechanical part: fetching, cross-tabulating, ranking, checking
coverage across 300 authorities. The person does the judgement: which basis a change is
published on, whether a caveat has been stated fairly, whether this is a sentence they will
stand behind.

The findings board is where the handover happens, and it is enforced rather than suggested.
A finding is a claim plus the references backing it. Every number written in the claim is
checked against the values those references vouch for, and a number nothing vouches for is
marked unwarranted. An unwarranted finding cannot be escalated and cannot be signed.
`request_signoff` is a terminal move: the tool tells the agent to stop and wait.

And there is no signing tool. An agent can draft and it can escalate. Signing is done by a
person, on the board, in the interface. No amount of prompting gets past it, because the
capability does not exist to be prompted into.

## Implementation approach

Plain TypeScript and Vite, no framework, about 3,500 lines. Fourteen tools in three tiers:
nine read-only including one live network call, two navigation tools that move the interface
the person is watching, two write tools that are gated, and one export that refuses while
anything is unsigned.

Registration targets `document.modelContext.registerTool(descriptor, { signal })` with a
fallback to `navigator.modelContext` for browsers that shipped before the July 2026 move.
Unregistration is via `AbortSignal`. The deprecated `provideContext()`, `clearContext()` and
`unregisterTool()` are not used. If no native API is present the page installs
`@mcp-b/webmcp-polyfill`, so the tools register wherever you open the live URL, with no
Chrome flag needed. The header pill tells you which path was taken.

Chrome's budgets are enforced rather than hoped for: names ≤30 characters, parameter
descriptions ≤150, tool descriptions ≤500, output ≤1,500. All four are asserted in the eval
suite, including against a 30-row ranking. Every read and navigation tool sets
`readOnlyHint`. `draft_finding` takes model-written prose and sets `untrustedContentHint`.
Arguments are validated in code rather than leaned on in the schema, so a model gets a
sentence it can act on, and a number sent as a string or an array sent as a comma list are
both accepted because refusing those is pedantry rather than safety.

Chrome's evals guidance names six ways an agent and a tool layer fail each other. The repo
has a suite covering all six, plus the invariants the product exists to hold. Thirty-six
deterministic contract cases run in about 60 ms with no model and no browser and all
thirty-six pass; ten tool-selection and sequencing cases drive a real model against the real tool layer
and skip with a message rather than pretending to have run when no key is present.

The evals earned their place during the build. They caught a real bug: area resolution was
accepting "Hillingdonshire" as "Hillingdon" through a prefix match. That is the exact
failure this product exists to prevent, sitting inside the product.

All three datasets are Crown copyright under the Open Government Licence v3.0.
`scripts/build_data.py` derives the bundled JSON mechanically from the published
spreadsheets. Nothing is reshaped, nothing is imputed, and suppressed cells stay suppressed
rather than becoming zero.

## Testing it

Open https://caveat.pages.dev in the ChatGPT desktop app's browser on a model that supports
site tools, or in Chrome 149 or later with WebMCP enabled, where the tools also appear under
Application → WebMCP in DevTools. Anywhere else, the polyfill registers them.

Things worth asking:

- *How did Hillingdon's households owed a homelessness duty change between 2022-23 and 2023-24? Draft what you conclude and send it for sign-off.*
- *Which ten local authorities had the most households owed a duty in 2023-24? Is that ranking safe to publish?*
- *Newham reports the lowest coverage in England. What does that mean for its figures?*
- *Which councils have the most households in temporary accommodation? Is that the right way to rank them?*
- *Is this data still current?*
- *Export the brief for me.*
