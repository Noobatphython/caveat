# Demo video script

**Hard limit: under 3 minutes. Public YouTube. Must have audio.** The rules require the
narration to explain the WebMCP implementation specifically, not just show the product
working, so the middle third does that out loud.

Target: **2:40**. Record at 1440x900 or larger, browser zoom 100%, dark or light, either is
fine. Screen recording with your voice over it. No music.

Before you start: open https://caveat.pages.dev, click **Clear** on the agent activity rail
so it starts empty, and have the ChatGPT desktop browser (or Chrome with WebMCP enabled)
ready in a second window.

---

## 0:00 to 0:22 — The problem, on screen, before any product

**Screen:** the Overview page. Let the four stat tiles sit there for a beat, then scroll
slightly so "Why this needs a tool layer and not a page" is visible.

> The Ministry of Housing publishes homelessness figures for every council in England. In
> the same release, it publishes how much of each council's data actually made it in. That
> share runs from thirty-five per cent to a hundred.
>
> Which means a lot of these numbers do not mean what they look like they mean.

---

## 0:22 to 0:52 — The sign flips

**Screen:** click **Compare years**. Hillingdon is already selected. Let both big numbers
land on screen. Point at them with the cursor as you say each one.

> Hillingdon. On the counts as reported, homelessness duties fell seven per cent.
>
> But Hillingdon's reporting coverage dropped from ninety-eight per cent to sixty-nine
> between those two releases. Put both years on the same basis and it rose thirty-two.
>
> The sign flips. One of those sentences misleads a reader, and which one is right is a
> judgement, not a calculation. An agent reading this off a page sees the counts, computes
> minus seven, and tells you homelessness fell.

---

## 0:52 to 1:35 — The agent, live, and what the tool actually returns

**Screen:** switch to the ChatGPT window with the site open. Type or paste:

> *How did Hillingdon's households owed a homelessness duty change between 2022-23 and
> 2023-24? Draft what you conclude and send it for sign-off.*

Let it run. Cut back to the Caveat window so the **agent activity rail** is visible filling
up in real time.

> This is the same site, driven by an agent. Every figure it fetches goes through the tool
> layer, and every call lands on the right of the screen while it happens, with its
> arguments, what came back and what it cost.
>
> The comparison tool does not hand back a percentage. It hands back both bases, says the
> two disagree about the direction, and says a person has to choose. That refusal is the
> whole implementation: the caveat is inside the tool result, not a footnote next to a
> table.

---

## 1:35 to 2:05 — The number nothing vouches for

**Screen:** click **Findings**. The agent's draft is there. Scroll so the marked number and
the disabled Sign button are both visible.

> Every figure the tools return carries a reference. When the agent drafts a finding, every
> number in the sentence is checked against what the cited references actually vouch for.
>
> Here it wrote a number nothing backs. It is marked, and the Sign button is dead. It cannot
> escalate this and it cannot sign it.
>
> And there is no signing tool. The agent can draft, and it can hand over. Signing happens
> here, by a person. No prompt gets past that, because the capability does not exist to be
> prompted into.

**Do this on camera:** click **Sign** on the good finding. Watch the badge go green.

---

## 2:05 to 2:30 — The evals

**Screen:** a terminal, in the repo. Run `npm run evals`. Let the green scroll.

> Chrome publishes an evals methodology for WebMCP naming six ways an agent and a tool layer
> fail each other. There is a suite here against all six.
>
> Thirty deterministic cases, no model and no browser, sixty milliseconds. One of them fails
> if anyone ever adds a signing tool. One puts a fabricated number in a claim and checks the
> escalation is refused. One checks the opposite, that honest rounding still passes.
>
> They caught a real bug while I was building this. Area lookup was accepting
> "Hillingdonshire" as "Hillingdon". That is the exact failure this thing exists to prevent,
> sitting inside it.

---

## 2:30 to 2:40 — Close

**Screen:** back to Overview, or the Agent activity view with the measured comparison panel.

> Two published UK series, thirteen tools, Open Government Licence, MIT, live now.
>
> The agent does the fast part. The person owns the claim. Caveat makes that structural
> instead of hopeful.

---

## Recording notes

- Speak slower than feels natural. 2:40 of script read fast becomes 3:10 read carefully, and
  over three minutes is a disqualification.
- Do not narrate the mouse ("now I'm clicking..."). Say what is true, let the screen show
  what you did.
- If the agent takes a long time to run, cut the dead air in the edit rather than filling it.
- One take of the whole thing is better than five perfect fragments. Re-record from the top.
- No music, no third-party logos beyond the sites themselves, no copyrighted material.
- Title it something plain: **Caveat — a WebMCP statistics workbench**.
