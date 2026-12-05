# RideOps Support Desk (v0)

A working internal tool built on the RideOps ticket data. The Streamlit dashboard (`app.py`) has been replaced by a TypeScript app in `frontend/`. `app.py` is kept only for reference and is no longer the frontend.

**Primary user:** the L1 support agent, at the moment they are about to escalate a ticket.
**Supporting views:** the support lead (open queue, agent coaching) and the head of operations (weekly scorecard).

## Run it

Option 1, no install: open `RideOps_Support_Desk.html` in any browser. The data is already inside the file.

Option 2, from source (Node 18 or newer):

```bash
cd frontend
npm install
npm run dev          # opens on http://localhost:5173
```

The app reads `../../rideops_support_tickets.csv` (the file in the project root) automatically. You can also load any CSV with the same columns using **Load CSV** in the top bar.

Other commands:

```bash
npm run build                      # production build into frontend/dist
SINGLE=1 npx vite build --outDir dist-single   # one self-contained HTML file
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
| Weekly scorecard | Head of operations | Outcome, drivers and guardrails week by week against targets |

## Code layout

```
frontend/
  src/data.ts          CSV parsing and the Ticket type
  src/metrics.ts       every calculation (pure functions, no UI)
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
