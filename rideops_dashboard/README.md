# RideOps Support Desk (v0)

A TypeScript (React + Vite) app in `frontend/`, with AI features powered by `openai/gpt-oss-120b` on Groq (falls back to `openai/gpt-oss-20b`).

**Primary user:** the L1 support agent, at the moment they are about to escalate a ticket.
**Supporting views:** the support lead (open queue, agent coaching) and the head of operations (weekly scorecard).

## Run it (Node 18 or newer)

```bash
cd frontend
npm install
cp env.example .env.local    # then paste your Groq key after GROQ_API_KEY=
npm run dev                  # http://localhost:5173, AI included
```

Without a key the dashboard still works; AI panels show a setup message. Never name the key `VITE_...`: Vite copies those into the public JavaScript.

## Deploy on Vercel

1. In Project Settings, Environment Variables, add `GROQ_API_KEY`, then redeploy.
2. Root Directory can be left blank or set to `rideops_dashboard/frontend`; both are configured.
3. After deploying, open Ask AI and click an example to confirm the key works.

`/api/ai` only runs the fixed tasks in `frontend/api/_tasks.js`, rejects cross-site browser calls and limits requests per instance. It has no login, so anyone with the link can use these tasks. Turn on Vercel Deployment Protection or add authentication before real use.

## What goes to Groq

| Feature | Sent |
|---|---|
| Triage, escalation assistant | The text you paste, ticket category, issue and client name |
| Duplicate finder | The ticket and up to 8 candidate escalations, including client names |
| Weekly briefing | Scorecard totals |
| Today's action plan | Up to 8 open tickets |
| Ask AI | Your question, the list of agents and categories, and the computed result table |

The app reads `../../rideops_support_tickets.csv` (the file in the project root) automatically. You can also load any CSV with the same columns using **Load CSV** in the top bar.

Other commands:

```bash
npm run build                      # production build into frontend/dist
SINGLE=1 npx vite build --outDir dist-single   # one self-contained HTML file (no AI: it needs the server)
npm run check-numbers              # prints every headline number from the same code the app uses
```

On Windows PowerShell, use `$env:SINGLE="1"; npx vite build --outDir dist-single` for the single-file build.

## What is in the app

| Tab | Who it is for | What it does |
|---|---|---|
| Diagnosis | Everyone | Why open tickets rose: volume vs the escalation loop, engineering verdicts, categories |
| Escalation check | L1 agent | Before escalating: shows the history of the same issue, flags a possible duplicate escalation from the last 14 days, runs a category checklist, and builds the escalation note. The note is only "ready" when checks and required details are done |
| Open queue | Support lead | Open tickets ranked by risk (age, priority, days with engineering, bounces), one click to run the check |
| Agents | Support lead | Escalation rate, bounce-back rate, reopen rate and first-close time per agent against the team |
| Weekly scorecard | Head of operations | Outcome, drivers and guardrails week by week, with an automatic AI briefing |
| Ask AI | Lead, head of operations | Plain-English questions; AI picks the query, the app computes the figures |

## Code layout

```
frontend/
  src/data.ts          CSV parsing and the Ticket type
  src/metrics.ts       every calculation (pure functions, no UI)
  src/ai.ts, query.ts, similar.ts   AI calls, "Ask AI" query runner, duplicate shortlist
  api/                 server-side Groq endpoint and prompts
  src/checklists.ts    per-category checks and required details (assumption: written from the data, to be edited by support + engineering)
  src/views/*.tsx      one file per tab
  src/components/      hand-built SVG charts
  scripts/             data copy step and the number check
```

## Assumptions

- "Avoidable escalation" = engineering verdict of Config issue, Not a bug (how-to), Insufficient info, Not reproducible or Duplicate.
- Times are read as IST wall-clock; the data is "as of" the end of 30 Sep 2026.
- Open tickets on a day = created on or before that moment and not yet finally closed.
- Checklists are a starting draft, not RideOps' real runbooks.
