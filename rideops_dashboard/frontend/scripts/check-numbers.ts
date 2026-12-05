// Prints the headline numbers using the exact same TypeScript code the app uses.
// Run: npm run check-numbers
import { readFileSync } from "node:fs";
import { parseTickets } from "../src/data";
import { headline, statsBy, weeklyScorecard } from "../src/metrics";

const csv = readFileSync(new URL("../src/data/tickets.csv", import.meta.url), "utf8");
const { tickets, skipped } = parseTickets(csv);
const h = headline(tickets);
const p = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);
console.log(`tickets ${tickets.length} (skipped ${skipped})`);
console.log(`open now ${h.openNow}, with eng ${h.openWithEngNow}, ever escalated ${h.openEverEscalatedNow}`);
console.log(`created ${h.firstMonthLabel} ${h.firstMonthCreated} -> ${h.lastMonthLabel} ${h.lastMonthCreated}`);
console.log(`avg open ${h.firstMonthLabel} ${h.avgOpenFirstMonth.toFixed(1)} -> ${h.lastMonthLabel} ${h.avgOpenLastMonth.toFixed(1)}`);
console.log(`escalated ${h.escalated} (${p(h.escalationRate)}), avoidable ${h.avoidable} (${p(h.avoidableShare)})`, h.byGroup);
console.log(`ping-pong ${h.pingPong} (${p(h.pingPongShare)})`);
console.log(`median close L1 ${h.medianCloseL1?.toFixed(1)}h, esc ${h.medianCloseEsc?.toFixed(1)}h, fixed ${h.medianCloseFixed?.toFixed(1)}h, bounced ${h.medianCloseBounced?.toFixed(1)}h`);
console.log(`reopen ${p(h.reopenRate)}, csat L1 ${h.csatL1?.toFixed(2)} esc ${h.csatEsc?.toFixed(2)}, backlog esc share ${p(h.avgBacklogEscShare)}`);
for (const a of statsBy(tickets, (t) => t.agent))
  console.log(a.key.padEnd(9), "esc", p(a.escalationRate), "sentBack", p(a.avoidableShare), "firstClose", a.medianFirstCloseL1?.toFixed(1), "reopen", p(a.reopenRate), "csat", a.csat?.toFixed(2));
for (const w of weeklyScorecard(tickets))
  console.log(new Date(w.weekStart).toISOString().slice(0, 10), w.partial ? "*" : " ", w.created, w.openAtEnd, w.openEscAtEnd, p(w.avoidableShare), p(w.pingPongShare), p(w.reopenRate), w.medianCloseEsc?.toFixed(0), w.csat?.toFixed(2));
