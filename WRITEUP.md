# RideOps Support: diagnosis, success measure, v0 and 4-week plan

## The recommendation in two minutes

Open tickets more than doubled from July to September (average 19 open a day in July, 43 in September; 48 open on 30 Sep). Volume grew 52% (390 to 592 tickets a month) across almost all 191 clients, which support cannot control. What support *can* control is the escalation loop: escalated tickets are 34% of volume but 72% of the open backlog on an average day, they take 6.9x longer to close (median 87 h vs 13 h), and **57% of escalations come back from engineering without a fix**. Fix the quality of escalations, not headcount. The v0 is an escalation check for L1 agents, plus a weekly scorecard to see if it works.

## 1. Diagnosis

**Volume is up, but that alone does not explain the backlog.** Tickets raised: 390 (Jul), 462 (Aug), 592 (Sep). Growth is spread across Enterprise and Mid-market and across categories; no single client explains it. Median close time for tickets L1 solves alone stayed short (10 h in July, 14 h in September), so L1 is mostly keeping up with its own work.

**The backlog lives in the escalation loop.**
- 486 of 1,444 tickets (34%) went to engineering.
- Engineering's verdicts: 211 fixed (43%); 108 config or how-to (L1 could have solved); 111 insufficient info or not reproducible; 56 duplicates of a known issue.
- 47% of escalations bounced between L1 and engineering 2 or 3 times. Every config and insufficient-info ticket has 2+ handoffs.
- Fixed escalations close in a median 2.7 days; bounced ones take 4.8 days.
- Escalated median close time is getting worse: 72 h (Jul), 89 h (Aug), 94 h (Sep).
- CSAT: 4.01 for L1-solved vs 3.11 for escalated; config-bounced tickets score 2.43.

**Both Meera and Sandeep are partly right.**
- Sandeep: more than half of what reaches engineering should not have, and roster sync plus live tracking produce 60% of the avoidable ones.
- Meera: escalations do disappear for days, but mostly because they bounce, not because engineering is slow on real bugs.
- Meera's "some agents close in a few hours" is a warning, not a model: Karan B has the fastest first close (6.4 h vs about 12 h team) but 30% of his tickets are reopened (team 11%) and his CSAT is the lowest (3.13). Rahul T escalates 62% of his tickets (team 34%) and 75% of those come back.

**What does not work.** I tested whether past outcomes for the same issue predict the next escalation's outcome. They do not (54% bounce when the issue was mostly fixed before vs 55% overall). So the tool fixes the process instead of guessing.

## 2. What "better" means and how to measure it weekly

| Role | Measure | Now (Sep) | Target this quarter |
|---|---|---|---|
| Outcome | Open tickets at week end | 27 to 48 | 25 or fewer (about July level) |
| Main driver | Escalations sent back or duplicate | 57% | 30% or less |
| Driver | Escalations bounced 2+ times | 47% | 20% or less |
| Driver | Median close time, escalated | about 4 days | 3 days or less |
| Guardrail | Closed tickets later reopened | 11% | 8% or less, must not rise |
| Guardrail | CSAT of closed tickets | 3.5 to 3.7 | 3.8 or more |

The guardrails stop the number being gamed by closing early or refusing to escalate. Ticket volume is shown as context, not a target.

Rough size of the prize: replaying Q3 as if L1 had handled config, how-to, duplicate and not-reproducible tickets in about 20 h, and insufficient-info ones had gone through in one pass, the average September backlog falls from 43 to about 29, roughly a third lower, with no new hires.

## 3. What I built (v0) and why

**User: the L1 agent**, at the moment of escalating. That is where the waste starts, and it is the one decision support fully owns.

**Escalation check** (runs on the real data, TypeScript app):
1. Pick an open ticket (or search any past ticket to replay it).
2. See the history of that exact issue: how often L1 solved it, how often engineering fixed it, and any escalation of the same issue in the last 14 days. That would have surfaced a related ticket for 42 of the 56 duplicates.
3. A category checklist: what L1 checks first (config) and what details engineering needs.
4. An escalation note is built as the agent works. It is marked "ready" only when checks and details are done, so tickets stop bouncing for missing information (219 of 486 bounced for config or missing detail).

It advises and does not block: a related ticket also appeared on real bugs, so the agent compares rather than being stopped.

**AI layer (openai/gpt-oss on Groq).** Code calculates every figure; AI handles the text work.
- Triage a raw client message into category, priority and a first reply.
- Fill required details from the agent's notes (only values it can quote from them), list what to ask, and draft the engineering note and client update.
- Compare the ticket with similar escalations from the last 14 days.
- Write the weekly briefing automatically, plan the lead's riskiest open tickets, and answer plain-English questions by choosing a query that the dashboard runs.

The agent still ticks the checks and sends every message. The AI features have not yet been evaluated on real agent work; the pilot should record how often their suggestions are accepted or corrected.

**Supporting views:** Open queue ranked by risk for Meera, Agents view for coaching, Weekly scorecard for Ritika, Diagnosis for the story.

**Left out on purpose:** auto-routing, automatic sending, and predicting engineering's verdict (past outcomes for the same issue text did not predict it), integrations with a ticketing tool, logins. These are for after the gate proves it works.

## 4. Next four weeks

**Week 1: agree and pilot.** Sit with Meera and Sandeep for one hour to fix the checklists for roster sync and live tracking (60% of avoidable escalations). Pilot the check with two agents, including the highest escalator. Start the weekly scorecard review.

**Week 2: known-issues list.** Engineering keeps a short list of open known issues with a client-facing line. The check shows it first. Add a "confirm with client before closing" step for agents with high reopen rates.

**Week 3: roll out to all 8 agents.** Track every check use: was the note ready, what did engineering decide. Engineering agrees a turnaround for escalations that arrive complete (proposal: first response within 1 working day).

**Week 4: review and decide.** Compare pilot vs non-pilot weeks on sent-back share, bounces and reopens. Fix the checklist items that still lead to bounces. Decide whether to move the check into the ticketing tool.

**Deliberately not doing:** hiring (no budget, and it would not fix bounces); speeding up closes as a target (it would reward Karan's pattern); cutting volume at the source this month (needs product fixes for roster sync and tracking; I would hand engineering the ranked list of repeat issues instead); building a predictive model.

## Assumptions

Avoidable = config, how-to, insufficient info, not reproducible or duplicate. Times are IST, data as of end of 30 Sep 2026. Checklists are drafted from the data, not from RideOps runbooks. Engineering effort is not in the data, so I use elapsed time, not engineer-hours.
