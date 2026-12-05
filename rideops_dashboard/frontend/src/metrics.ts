import type { Ticket } from "./data";

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

// ---------------------------------------------------------------------------
// Engineering outcome groups. This is the core of the diagnosis: most
// escalations come back from engineering without a code fix.
// ---------------------------------------------------------------------------
export type OutcomeGroup = "fixed" | "l1" | "info" | "known" | "pending";

export const OUTCOME_GROUP: Record<string, OutcomeGroup> = {
  "Fixed": "fixed",
  "Config issue - returned to L1": "l1",
  "Not a bug - how-to": "l1",
  "Insufficient info - returned to L1": "info",
  "Not reproducible": "info",
  "Duplicate of known issue": "known",
};

export const GROUP_LABEL: Record<OutcomeGroup, string> = {
  fixed: "Real bug, fixed by engineering",
  l1: "L1 could have solved it (config or how-to)",
  info: "Sent without enough detail (insufficient info or not reproducible)",
  known: "Already-known issue (duplicate)",
  pending: "Still with engineering, no verdict yet",
};

export const GROUP_SHORT: Record<OutcomeGroup, string> = {
  fixed: "Fixed",
  l1: "L1 could solve",
  info: "Missing detail",
  known: "Known issue",
  pending: "No verdict",
};

export function outcomeGroup(t: Ticket): OutcomeGroup {
  return OUTCOME_GROUP[t.engOutcome] ?? "pending";
}

/** An escalation that engineering did not need to fix. */
export function isAvoidable(t: Ticket): boolean {
  const g = outcomeGroup(t);
  return t.escalated && (g === "l1" || g === "info" || g === "known");
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export function mean(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function share(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

export function closeHours(t: Ticket): number | null {
  return t.finalClosedAt === null ? null : (t.finalClosedAt - t.createdAt) / HOUR;
}

export function firstCloseHours(t: Ticket): number | null {
  return t.firstClosedAt === null ? null : (t.firstClosedAt - t.createdAt) / HOUR;
}

export function isOpenAt(t: Ticket, at: number): boolean {
  return t.createdAt <= at && (t.finalClosedAt === null || t.finalClosedAt > at);
}

/** The moment the data was pulled: end of the day of the latest timestamp in the file. */
export function dataAsOf(tickets: Ticket[]): number {
  let max = 0;
  for (const t of tickets) {
    max = Math.max(max, t.createdAt, t.firstResponseAt ?? 0, t.firstClosedAt ?? 0, t.finalClosedAt ?? 0);
  }
  const d = new Date(max);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59);
}

export function mondayOf(ts: number): number {
  const d = new Date(ts);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow);
}

// ---------------------------------------------------------------------------
// Headline diagnosis
// ---------------------------------------------------------------------------
export interface Headline {
  total: number;
  asOf: number;
  openNow: number;
  openWithEngNow: number;
  openEverEscalatedNow: number;
  firstMonthCreated: number;
  lastMonthCreated: number;
  firstMonthLabel: string;
  lastMonthLabel: string;
  avgOpenFirstMonth: number;
  avgOpenLastMonth: number;
  escalated: number;
  escalationRate: number | null;
  avoidable: number;
  avoidableShare: number | null;
  byGroup: Record<OutcomeGroup, number>;
  pingPong: number;
  pingPongShare: number | null;
  medianCloseL1: number | null;
  medianCloseEsc: number | null;
  medianCloseFixed: number | null;
  medianCloseBounced: number | null;
  reopenRate: number | null;
  csatL1: number | null;
  csatEsc: number | null;
  avgBacklogEscShare: number | null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string): string {
  const [, m] = key.split("-");
  return MONTHS[Number(m) - 1];
}

/** Daily open-ticket snapshots (taken at 18:00 each day). */
export function dailyBacklog(tickets: Ticket[]): { day: number; open: number; openEsc: number }[] {
  if (!tickets.length) return [];
  const asOf = dataAsOf(tickets);
  const start = mondayOf(tickets[0].createdAt);
  const out: { day: number; open: number; openEsc: number }[] = [];
  for (let day = start; day <= asOf; day += DAY) {
    const at = Math.min(day + 18 * HOUR, asOf);
    let open = 0;
    let openEsc = 0;
    for (const t of tickets) {
      if (isOpenAt(t, at)) {
        open++;
        if (t.escalated) openEsc++;
      }
    }
    out.push({ day, open, openEsc });
  }
  return out;
}

export function headline(tickets: Ticket[]): Headline {
  const asOf = dataAsOf(tickets);
  const open = tickets.filter((t) => t.finalClosedAt === null);
  const esc = tickets.filter((t) => t.escalated);
  const byGroup: Record<OutcomeGroup, number> = { fixed: 0, l1: 0, info: 0, known: 0, pending: 0 };
  for (const t of esc) byGroup[outcomeGroup(t)]++;
  const avoidable = esc.filter(isAvoidable).length;
  const decided = esc.length - byGroup.pending;

  const months = [...new Set(tickets.map((t) => monthKey(t.createdAt)))].sort();
  const first = months[0] ?? "";
  const last = months[months.length - 1] ?? "";

  const daily = dailyBacklog(tickets);
  const avgOpen = (key: string) =>
    mean(daily.filter((d) => monthKey(d.day) === key).map((d) => d.open)) ?? 0;
  const totOpen = daily.reduce((a, d) => a + d.open, 0);
  const totOpenEsc = daily.reduce((a, d) => a + d.openEsc, 0);

  const closedL1 = tickets.filter((t) => !t.escalated).map(closeHours).filter((x): x is number => x !== null);
  const closedEsc = esc.map(closeHours).filter((x): x is number => x !== null);
  const bounced = esc.filter((t) => ["l1", "info"].includes(outcomeGroup(t)));

  const csatOf = (xs: Ticket[]) => mean(xs.map((t) => t.csat).filter((x): x is number => x !== null));
  const everClosed = tickets.filter((t) => t.firstClosedAt !== null);

  return {
    total: tickets.length,
    asOf,
    openNow: open.length,
    openWithEngNow: open.filter((t) => /engineering/i.test(t.status)).length,
    openEverEscalatedNow: open.filter((t) => t.escalated).length,
    firstMonthCreated: tickets.filter((t) => monthKey(t.createdAt) === first).length,
    lastMonthCreated: tickets.filter((t) => monthKey(t.createdAt) === last).length,
    firstMonthLabel: first ? monthLabel(first) : "",
    lastMonthLabel: last ? monthLabel(last) : "",
    avgOpenFirstMonth: avgOpen(first),
    avgOpenLastMonth: avgOpen(last),
    escalated: esc.length,
    escalationRate: share(esc.length, tickets.length),
    avoidable,
    avoidableShare: share(avoidable, decided),
    byGroup,
    pingPong: esc.filter((t) => t.engHandoffs >= 2).length,
    pingPongShare: share(esc.filter((t) => t.engHandoffs >= 2).length, esc.length),
    medianCloseL1: median(closedL1),
    medianCloseEsc: median(closedEsc),
    medianCloseFixed: median(esc.filter((t) => outcomeGroup(t) === "fixed").map(closeHours).filter((x): x is number => x !== null)),
    medianCloseBounced: median(bounced.map(closeHours).filter((x): x is number => x !== null)),
    reopenRate: share(everClosed.filter((t) => t.reopenCount > 0).length, everClosed.length),
    csatL1: csatOf(tickets.filter((t) => !t.escalated)),
    csatEsc: csatOf(esc),
    avgBacklogEscShare: share(totOpenEsc, totOpen),
  };
}

// ---------------------------------------------------------------------------
// Weekly scorecard: the success measure, tracked week by week
// ---------------------------------------------------------------------------
export interface WeekRow {
  weekStart: number;
  partial: boolean;
  created: number;
  closed: number;
  openAtEnd: number;
  openEscAtEnd: number;
  escalated: number;
  escalationRate: number | null;
  avoidableShare: number | null;
  pingPongShare: number | null;
  reopenRate: number | null;
  medianCloseEsc: number | null;
  csat: number | null;
}

export const TARGETS = {
  openAtEnd: 25,
  avoidableShare: 0.3,
  pingPongShare: 0.2,
  reopenRate: 0.08,
  medianCloseEsc: 72,
  csat: 3.8,
};

export function weeklyScorecard(tickets: Ticket[]): WeekRow[] {
  if (!tickets.length) return [];
  const asOf = dataAsOf(tickets);
  const rows: WeekRow[] = [];
  for (let ws = mondayOf(tickets[0].createdAt); ws <= asOf; ws += 7 * DAY) {
    const we = ws + 7 * DAY;
    const snap = Math.min(we - 60_000, asOf);
    const created = tickets.filter((t) => t.createdAt >= ws && t.createdAt < we);
    const closed = tickets.filter((t) => t.finalClosedAt !== null && t.finalClosedAt >= ws && t.finalClosedAt < we);
    const firstClosed = tickets.filter((t) => t.firstClosedAt !== null && t.firstClosedAt >= ws && t.firstClosedAt < we);
    const esc = created.filter((t) => t.escalated);
    const decided = esc.filter((t) => outcomeGroup(t) !== "pending");
    const closedEsc = closed.filter((t) => t.escalated);
    rows.push({
      weekStart: ws,
      partial: we - 1 > asOf || tickets[0].createdAt > ws + DAY,
      created: created.length,
      closed: closed.length,
      openAtEnd: tickets.filter((t) => isOpenAt(t, snap)).length,
      openEscAtEnd: tickets.filter((t) => t.escalated && isOpenAt(t, snap)).length,
      escalated: esc.length,
      escalationRate: share(esc.length, created.length),
      avoidableShare: share(decided.filter(isAvoidable).length, decided.length),
      pingPongShare: share(esc.filter((t) => t.engHandoffs >= 2).length, esc.length),
      reopenRate: share(firstClosed.filter((t) => t.reopenCount > 0).length, firstClosed.length),
      medianCloseEsc: median(closedEsc.map(closeHours).filter((x): x is number => x !== null)),
      csat: mean(closed.map((t) => t.csat).filter((x): x is number => x !== null)),
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Breakdowns
// ---------------------------------------------------------------------------
export interface GroupStats {
  key: string;
  tickets: number;
  escalated: number;
  escalationRate: number | null;
  avoidable: number;
  avoidableShare: number | null;
  pingPongShare: number | null;
  medianFirstCloseL1: number | null;
  medianClose: number | null;
  reopenRate: number | null;
  csat: number | null;
  openNow: number;
}

export function statsBy(tickets: Ticket[], keyOf: (t: Ticket) => string): GroupStats[] {
  const groups = new Map<string, Ticket[]>();
  for (const t of tickets) {
    const k = keyOf(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(t);
  }
  return [...groups.entries()].map(([key, ts]) => {
    const esc = ts.filter((t) => t.escalated);
    const decided = esc.filter((t) => outcomeGroup(t) !== "pending");
    const everClosed = ts.filter((t) => t.firstClosedAt !== null);
    const l1 = ts.filter((t) => !t.escalated);
    return {
      key,
      tickets: ts.length,
      escalated: esc.length,
      escalationRate: share(esc.length, ts.length),
      avoidable: esc.filter(isAvoidable).length,
      avoidableShare: share(decided.filter(isAvoidable).length, decided.length),
      pingPongShare: share(esc.filter((t) => t.engHandoffs >= 2).length, esc.length),
      medianFirstCloseL1: median(l1.map(firstCloseHours).filter((x): x is number => x !== null)),
      medianClose: median(ts.map(closeHours).filter((x): x is number => x !== null)),
      reopenRate: share(everClosed.filter((t) => t.reopenCount > 0).length, everClosed.length),
      csat: mean(ts.map((t) => t.csat).filter((x): x is number => x !== null)),
      openNow: ts.filter((t) => t.finalClosedAt === null).length,
    };
  });
}

/** Team-relative flags for an agent row, written in plain words. */
export function agentFlags(row: GroupStats, team: GroupStats): string[] {
  const flags: string[] = [];
  const r = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? a / b : null);
  const esc = r(row.escalationRate, team.escalationRate);
  if (esc !== null && esc >= 1.5) flags.push(`Escalates ${esc.toFixed(1)}x the team rate`);
  if (esc !== null && esc <= 0.6) flags.push(`Escalates far less than the team`);
  const reo = r(row.reopenRate, team.reopenRate);
  if (reo !== null && reo >= 1.8) flags.push(`Reopens ${reo.toFixed(1)}x the team rate`);
  const fc = r(row.medianFirstCloseL1, team.medianFirstCloseL1);
  if (fc !== null && fc <= 0.65 && reo !== null && reo >= 1.8) flags.push("Fast closes are coming back as reopens");
  const av = row.avoidableShare !== null && team.avoidableShare !== null ? row.avoidableShare - team.avoidableShare : null;
  if (av !== null && av >= 0.12) flags.push(`${Math.round(row.avoidableShare! * 100)}% of escalations bounce back`);
  return flags;
}

// ---------------------------------------------------------------------------
// Escalation check: what history says about one issue
// ---------------------------------------------------------------------------
export interface RelatedEscalation {
  id: string;
  engTicketId: string;
  createdAt: number;
  outcome: string;
  stillOpen: boolean;
}

export interface IssueHistory {
  description: string;
  category: string;
  seen: number;
  solvedAtL1: number;
  escalated: number;
  groups: Record<OutcomeGroup, number>;
  medianCloseL1: number | null;
  medianCloseEsc: number | null;
  recent: RelatedEscalation[];
}

/** Everything known about this issue *before* `before` (no peeking at the future). */
export function issueHistory(tickets: Ticket[], description: string, category: string, before: number, excludeId?: string): IssueHistory {
  const same = tickets.filter(
    (t) => t.description === description && t.category === category && t.createdAt < before && t.id !== excludeId,
  );
  const esc = same.filter((t) => t.escalated);
  const groups: Record<OutcomeGroup, number> = { fixed: 0, l1: 0, info: 0, known: 0, pending: 0 };
  for (const t of esc) {
    // Only count a verdict if engineering had given it before the moment we are looking from.
    const knownByThen = t.finalClosedAt !== null && t.finalClosedAt < before;
    groups[knownByThen ? outcomeGroup(t) : "pending"]++;
  }
  const solved = same.filter((t) => !t.escalated && t.finalClosedAt !== null && t.finalClosedAt < before);
  const recent = esc
    .filter((t) => t.createdAt >= before - 14 * DAY)
    .map((t) => ({
      id: t.id,
      engTicketId: t.engTicketId,
      createdAt: t.createdAt,
      outcome: t.finalClosedAt !== null && t.finalClosedAt < before ? t.engOutcome : "Still open with engineering",
      stillOpen: !(t.finalClosedAt !== null && t.finalClosedAt < before),
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
  return {
    description,
    category,
    seen: same.length,
    solvedAtL1: solved.length,
    escalated: esc.length,
    groups,
    medianCloseL1: median(solved.map(closeHours).filter((x): x is number => x !== null)),
    medianCloseEsc: median(esc.filter((t) => t.finalClosedAt !== null && t.finalClosedAt < before).map(closeHours).filter((x): x is number => x !== null)),
    recent,
  };
}

export type Verdict = "duplicate" | "notEng" | "gate";

export interface Recommendation {
  verdict: Verdict;
  title: string;
  reason: string;
}

/**
 * Deliberately simple and explainable. We tested a "predict the verdict from history" rule and it had no lift
 * (about 57% of escalations bounce whatever it said), so the check does not guess. It does two things that do work:
 * surfaces a possible duplicate, and gates the escalation on checks and details.
 */
export function recommend(h: IssueHistory, notEngineering: boolean): Recommendation {
  if (h.recent.length > 0) {
    const open = h.recent.filter((r) => r.stillOpen);
    const ids = h.recent.slice(0, 3).map((r) => r.engTicketId || r.id).join(", ");
    return {
      verdict: "duplicate",
      title: "Possible duplicate: compare before escalating",
      reason: `${h.recent.length} escalation(s) for this exact issue in the last 14 days (${ids})${
        open.length ? `, ${open.length} still open with engineering` : ""
      }. If it is the same problem, link this ticket and update the client instead of opening a new engineering ticket. If it was fixed and is back, say so in the note.`,
    };
  }
  if (notEngineering) {
    return {
      verdict: "notEng",
      title: "Usually not an engineering issue",
      reason: "Tickets in this category are almost always solved by L1 or operations. Escalate only if the checks below point to a software fault.",
    };
  }
  return {
    verdict: "gate",
    title: "Run the checks, then escalate with the full note",
    reason: `Across all categories, more than half of escalations come back without a fix, mostly for config questions or missing details. The note below is ready only when the checks are done and engineering has what it needs.`,
  };
}

// ---------------------------------------------------------------------------
// Open queue risk
// ---------------------------------------------------------------------------
export interface QueueItem {
  t: Ticket;
  ageDays: number;
  risk: number;
  reasons: string[];
}

export function openQueue(tickets: Ticket[]): QueueItem[] {
  const asOf = dataAsOf(tickets);
  return tickets
    .filter((t) => t.finalClosedAt === null)
    .map((t) => {
      const ageDays = (asOf - t.createdAt) / DAY;
      const reasons: string[] = [];
      let risk = ageDays;
      if (/engineering/i.test(t.status) && ageDays > 3) {
        reasons.push("With engineering over 3 days");
        risk += 5;
      }
      if (t.engHandoffs >= 2) {
        reasons.push(`Bounced ${t.engHandoffs} times`);
        risk += 3 * t.engHandoffs;
      }
      if (t.reopenCount > 0) {
        reasons.push(`Reopened ${t.reopenCount}x`);
        risk += 3;
      }
      if (t.priority === "P1" || t.priority === "P2") {
        reasons.push(t.priority);
        risk += t.priority === "P1" ? 8 : 4;
      }
      if (t.tier === "Enterprise") risk += 2;
      return { t, ageDays, risk, reasons };
    })
    .sort((a, b) => b.risk - a.risk);
}
