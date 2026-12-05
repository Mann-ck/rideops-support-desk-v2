/** "Ask the data": the model only chooses a query; every number is computed here. */
import type { Ticket } from "./data";
import { closeHours, firstCloseHours, isAvoidable, mean, median, mondayOf, monthKey, monthLabel, outcomeGroup, share } from "./metrics";
import { day, hrs, num, pct } from "./fmt";

export interface QueryPlan {
  answerable: boolean;
  reason: string;
  metric: string;
  groupBy: string;
  filters: { category: string; agent: string; client: string; tier: string; priority: string; channel: string; month: string; escalated: string };
  order: "highest" | "lowest";
  limit: number;
}

const nums = (ts: Ticket[], f: (t: Ticket) => number | null) => ts.map(f).filter((x): x is number => x !== null);

interface Metric { label: string; compute: (ts: Ticket[]) => { value: number | null; n: number }; fmt: (x: number | null) => string }

const rate = (base: (ts: Ticket[]) => Ticket[], hit: (t: Ticket) => boolean) => (ts: Ticket[]) => {
  const b = base(ts);
  return { value: share(b.filter(hit).length, b.length), n: b.length };
};
const stat = (agg: (x: number[]) => number | null, f: (t: Ticket) => number | null) => (ts: Ticket[]) => {
  const v = nums(ts, f);
  return { value: agg(v), n: v.length };
};
const count = (hit: (t: Ticket) => boolean) => (ts: Ticket[]) => ({ value: ts.filter(hit).length, n: ts.length });
const whole = (x: number | null) => num(x, 0);
const p = (x: number | null) => pct(x, 1);

export const METRICS: Record<string, Metric> = {
  tickets: { label: "Tickets raised", compute: count(() => true), fmt: whole },
  open_now: { label: "Open at the data pull", compute: count((t) => t.finalClosedAt === null), fmt: whole },
  escalated: { label: "Escalated tickets", compute: count((t) => t.escalated), fmt: whole },
  escalation_rate: { label: "Escalation rate", compute: rate((ts) => ts, (t) => t.escalated), fmt: p },
  sent_back_rate: { label: "Escalations sent back or duplicate", compute: rate((ts) => ts.filter((t) => t.escalated && outcomeGroup(t) !== "pending"), isAvoidable), fmt: p },
  bounced_rate: { label: "Escalations with 2+ handoffs", compute: rate((ts) => ts.filter((t) => t.escalated), (t) => t.engHandoffs >= 2), fmt: p },
  reopen_rate: { label: "Reopen rate", compute: rate((ts) => ts.filter((t) => t.firstClosedAt !== null), (t) => t.reopenCount > 0), fmt: p },
  csat: { label: "Average CSAT", compute: stat(mean, (t) => t.csat), fmt: (x) => num(x, 2) },
  median_close_hours: { label: "Median time to close (closed tickets only)", compute: stat(median, closeHours), fmt: hrs },
  median_first_close_hours: { label: "Median time to first close (closed tickets only)", compute: stat(median, firstCloseHours), fmt: hrs },
};

const FIELD: Record<string, (t: Ticket) => string> = {
  category: (t) => t.category,
  agent: (t) => t.agent,
  client: (t) => t.clientName,
  tier: (t) => t.tier,
  priority: (t) => t.priority,
  channel: (t) => t.channel,
  month: (t) => monthLabel(monthKey(t.createdAt)),
};

/** Allowed filter values, sent to the model so it uses exact spellings. */
export function filterValues(tickets: Ticket[]) {
  const uniq = (k: string) => [...new Set(tickets.map(FIELD[k]))].sort();
  return { category: uniq("category"), agent: uniq("agent"), tier: uniq("tier"), priority: uniq("priority"), channel: uniq("channel"), month: [...new Set(tickets.map(FIELD.month))], client: "any client name as written in the question" };
}

export interface QueryResult { title: string; rows: { label: string; value: string; n: number }[]; scope: string }

export function runQuery(tickets: Ticket[], plan: QueryPlan): QueryResult {
  const metric = METRICS[plan.metric];
  if (!metric) throw new Error("That measure is not available.");
  let ts = tickets;
  const scope: string[] = [];
  for (const [k, raw] of Object.entries(plan.filters)) {
    const want = raw.trim().toLowerCase();
    if (!want) continue;
    if (k === "escalated") ts = ts.filter((t) => t.escalated === (want === "yes"));
    else if (FIELD[k]) ts = ts.filter((t) => FIELD[k](t).toLowerCase() === want);
    scope.push(`${k} = ${raw}`);
  }
  if (!ts.length) throw new Error(`No tickets match ${scope.join(", ")}.`);

  const key = (t: Ticket): string => {
    if (plan.groupBy === "week") return String(mondayOf(t.createdAt));
    if (plan.groupBy === "eng_outcome") return t.escalated ? t.engOutcome || "No verdict" : "Not escalated";
    return FIELD[plan.groupBy]?.(t) ?? "All matching tickets";
  };
  const groups = new Map<string, Ticket[]>();
  for (const t of ts) {
    const k = key(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(t);
  }
  const timeSeries = plan.groupBy === "week" || plan.groupBy === "month"; // tickets are already in date order
  let entries = [...groups.entries()].map(([k, g]) => ({ k, ...metric.compute(g) })).filter((e) => e.value !== null);
  if (!timeSeries) entries.sort((a, b) => (plan.order === "lowest" ? a.value! - b.value! : b.value! - a.value!));
  entries = timeSeries ? entries.slice(-30) : entries.slice(0, Math.max(1, Math.min(30, plan.limit || 10)));

  return {
    title: metric.label + (plan.groupBy !== "none" ? ` by ${plan.groupBy.replace("_", " ")}` : ""),
    rows: entries.map((e) => ({ label: plan.groupBy === "week" ? `Week of ${day(Number(e.k))}` : e.k, value: metric.fmt(e.value), n: e.n })),
    scope: `${ts.length} tickets${scope.length ? ` where ${scope.join(", ")}` : ""}, grouped by the date raised`,
  };
}
