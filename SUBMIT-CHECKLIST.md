# What is done, what is left, and exactly what to paste where

Last updated 27 August 2026.

**Deadline: Thursday 3 September, 21:00 UK.** No edits accepted after it closes. Aim to
submit Wednesday evening, because two sponsor pages quote a later time than the binding one
and the Devpost rules page is what counts.

---

## Done

| | |
|---|---|
| Live site | https://caveat.pages.dev, Cloudflare Pages, no flag needed to see the tools |
| Public repo | https://github.com/Noobatphython/caveat, MIT licence detected by GitHub, branch `main` |
| Licence file | `LICENSE` at repo root, which the rules require to be detectable |
| Tools | 14 registered, verified live in Chrome, one of them a live gov.uk call |
| Evals | 36 of 36 contract cases passing, `npm run evals` |
| Description | written to their four required headings, in `SUBMISSION.md` |
| Video script | shot by shot, timed to 2:40, in `VIDEO-SCRIPT.md` |
| Thumbnail | `caveat-thumb.png` in this folder, 1200 x 630 |
| WebMCP work dated after 25 Aug | yes, the whole repo was written on 27 August |

## Left to do, in order

### 1. Netlify's free credits. Closes Tuesday 1 September, 20:00 UK.
Nothing to do with winning, and it expires first. 3,000 credits for the first 1,000
builders. Form: https://forms.gle/xw75XGUQzCXEiALc7 (needs a Devpost registration, joining
the Netlify Discord, and a Netlify Team ID).

While you are at it, and with no deadline pressure:
- Vercel $30, code `OAIWEBMH-9E2F-MUT4` at https://credits.vercel.sh/redeem
- Render $50 at https://credits-portal-mmdm.onrender.com/claim/openai-hackathon
- Cloudflare $20 at https://webmcp-challenge.examples.workers.dev/

### 2. A Devpost account, and join the hackathon.
https://webmcp.devpost.com, **Join hackathon**. I cannot create an account or enter a
password for you, so this one is yours. Sign in with GitHub if you want the repo link to
attach itself.

### 3. Record the video.
`VIDEO-SCRIPT.md` has it shot by shot. **Hard limit three minutes, public on YouTube, must
have audio, and the narration has to explain the WebMCP implementation specifically, not
just show the thing working.** Over three minutes is a disqualification, so read slower than
feels natural and check the final runtime before uploading.

Set the YouTube visibility to Public, not Unlisted. The rules ask for public.

### 4. Submit.

---

## Field by field

Devpost's form, in the order it asks.

**Project name**
```
Caveat
```

**Elevator pitch** (200 characters, this one is 179)
```
A statistics workbench where WebMCP tools carry the publisher's caveats, so an agent cannot state a figure the data does not support. It can draft a claim. Only a person can sign it.
```

**Project details**
Paste everything in `SUBMISSION.md` from the line `## The problem` down to the end. Keep the
headings as they are: `Why WebMCP fits`, `How it improves the user experience`, `What
human-agent collaboration it enables` and `Implementation approach` are the four things the
form asks for, in its own words, and matching its structure is free signal to a judge
skimming hundreds of entries.

**Built with** (tags)
```
typescript, vite, webmcp, model-context-protocol, cloudflare-pages, python, pandas, open-data, gov-uk
```

**Try it out links**
```
https://caveat.pages.dev
https://github.com/Noobatphython/caveat
```

**Video demo link**
Your YouTube URL, once recorded.

**Image gallery**
Upload `caveat-thumb.png` from this folder first, so it becomes the thumbnail. Worth adding
two or three more: the temporary accommodation view with Birmingham flagged, the findings
board with the unwarranted number marked, and the agent activity rail mid-run. Take them
yourself at whatever moment looks best to you.

**Testing instructions**, if it asks
```
Open https://caveat.pages.dev in the ChatGPT desktop app's browser on a model that
supports site tools, or in Chrome 149+ with WebMCP enabled, where the tools also appear
under Application > WebMCP in DevTools. Anywhere else the page installs the WebMCP
polyfill, so the tools register with no flag needed. The pill in the header tells you
which path was taken.

Worth asking:
- How did Hillingdon's households owed a homelessness duty change between 2022-23 and
  2023-24? Draft what you conclude and send it for sign-off.
- Which councils have the most households in temporary accommodation? Is that the right
  way to rank them?
- Is this data still current?
```

**Team**
Solo. Swag, ChatGPT Pro and AI Ultra cap at three team members, which is not a constraint here.

---

## Worth knowing before you submit

- **One submission per entrant.** The rules say so in one place and imply otherwise in
  another; a participant flagged the contradiction on the forum and organisers have not
  replied. Behave as though one is the limit.
- **Each project is eligible for one prize only.** There are no stackable sponsor
  categories, so there is nothing to game by mentioning every sponsor.
- **Ten winners.** $3,000 cash from OpenAI plus $500 from Netlify, so $3,500 cash each,
  and roughly $14,500 more in credits and subscriptions. About a fifth of the headline
  figure is cash you can spend on anything.
- **Office hours, Monday 31 August, 19:00 UK.** The last chance for fresh signal from the
  organisers before the deadline.
- **Judging runs 4 to 21 September, winners announced around 23 September.**

## What is not started

**Prometheus September AI Challenge**, the second target. Deadline Saturday 5 September
17:00 PDT, which is 01:00 UK on Sunday the 6th. $1,000 first prize, only around 170
registered, students only. Brief: an AI or machine learning educational tool. Rubric is four
equal quarters: educational impact, creative use of AI, technical execution, and pitch.

A whole quarter of the marks is a two-minute video, which most student entries treat as an
afterthought. StudyStamp and Quotient are both plausible bases. Nothing has been built for
it yet.
