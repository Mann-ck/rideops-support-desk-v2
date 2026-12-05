import { useMemo } from "react";
import type { Ticket } from "../data";
import { GROUP_LABEL, type OutcomeGroup, headline, statsBy, weeklyScorecard } from "../metrics";
import { WeekChart, HBar } from "../components/Charts";
import { day, hrs, num, pct } from "../fmt";

export function Overview({ tickets }: { tickets: Ticket[] }) {
  const h = useMemo(() => headline(tickets), [tickets]);
  const weeks = useMemo(() => weeklyScorecard(tickets), [tickets]);
  const cats = useMemo(
    () => statsBy(tickets, (t) => t.category).sort((a, b) => b.avoidable - a.avoidable),
    [tickets],
  );

  const volGrowth = h.firstMonthCreated ? h.lastMonthCreated / h.firstMonthCreated - 1 : null;
  const openGrowth = h.avgOpenFirstMonth ? h.avgOpenLastMonth / h.avgOpenFirstMonth - 1 : null;
  const slower = h.medianCloseL1 && h.medianCloseEsc ? h.medianCloseEsc / h.medianCloseL1 : null;
  const order: OutcomeGroup[] = ["fixed", "l1", "info", "known", "pending"];
  const maxGroup = Math.max(...order.map((g) => h.byGroup[g]));
  const maxAvoid = Math.max(1, ...cats.map((c) => c.avoidable));

  return (
    <div className="stack">
      <section className="lede">
        <p>
          Open tickets went from an average of <b>{num(h.avgOpenFirstMonth, 0)}</b> a day in {h.firstMonthLabel} to{" "}
          <b>{num(h.avgOpenLastMonth, 0)}</b> in {h.lastMonthLabel} ({pct(openGrowth)}). Two things drive it. New tickets
          rose {pct(volGrowth)} across almost every client and category, which support cannot control. And escalated
          tickets stay open <b>{num(slower, 1)}x</b> longer than ones L1 solves, yet only{" "}
          <b>{pct(h.byGroup.fixed / Math.max(1, h.escalated - h.byGroup.pending))}</b> of escalations end in an
          engineering fix. The rest come back as config questions, missing details or known issues.
        </p>
        <p className="muted-text">
          {h.total.toLocaleString()} tickets, data pulled {day(h.asOf)}. Escalated tickets make up{" "}
          {pct(h.escalationRate)} of volume but {pct(h.avgBacklogEscShare)} of the open backlog on an average day.
        </p>
      </section>

      <section className="kpis">
        <Kpi label="Open right now" value={String(h.openNow)} note={`${h.openWithEngNow} sitting with engineering`} />
        <Kpi label="Escalations engineering did not need to fix" value={pct(h.avoidableShare)} note={`${h.avoidable} of ${h.escalated - h.byGroup.pending} with a verdict`} tone="warn" />
        <Kpi label="Escalations bounced 2 or more times" value={pct(h.pingPongShare)} note={`${h.pingPong} tickets went back and forth`} tone="warn" />
        <Kpi label="Median time to close" value={`${hrs(h.medianCloseL1)} / ${hrs(h.medianCloseEsc)}`} note="solved at L1 / escalated" />
        <Kpi label="Reopened after closing" value={pct(h.reopenRate)} note="guardrail: must not rise" />
        <Kpi label="CSAT" value={`${num(h.csatL1, 2)} / ${num(h.csatEsc, 2)}`} note="solved at L1 / escalated" />
      </section>

      <div className="grid-2">
        <section className="panel">
          <h2>Tickets raised per week</h2>
          <p className="panel-note">Darker part of each bar: tickets escalated to engineering.</p>
          <WeekChart
            kind="bar"
            valueLabel="Raised"
            subLabel="Escalated"
            points={weeks.map((w) => ({ label: day(w.weekStart), value: w.created, sub: w.escalated, muted: w.partial }))}
          />
        </section>
        <section className="panel">
          <h2>Open tickets at the end of each week</h2>
          <p className="panel-note">Lower line: open tickets that have been escalated at least once.</p>
          <WeekChart
            kind="line"
            valueLabel="Open"
            subLabel="Of which escalated"
            points={weeks.map((w) => ({
              label: day(w.weekStart),
              value: w.openAtEnd,
              sub: w.openEscAtEnd,
              muted: w.partial,
            }))}
          />
        </section>
      </div>

      <div className="grid-2">
        <section className="panel">
          <h2>What engineering did with {h.escalated} escalations</h2>
          <table className="table">
            <tbody>
              {order.map((g) => (
                <tr key={g}>
                  <td>{GROUP_LABEL[g]}</td>
                  <td className="n">{h.byGroup[g]}</td>
                  <td className="bar-cell">
                    <HBar value={h.byGroup[g]} max={maxGroup} tone={g === "fixed" ? "ok" : g === "pending" ? "soft" : "warn"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="panel-note">
            Fixed escalations closed in a median of {hrs(h.medianCloseFixed)}. Ones sent back to L1 took{" "}
            {hrs(h.medianCloseBounced)}, because each bounce adds another wait in two queues.
          </p>
        </section>

        <section className="panel">
          <h2>Where the avoidable escalations come from</h2>
          <table className="table">
            <thead>
              <tr>
                <th>Category</th>
                <th className="n">Tickets</th>
                <th className="n">Escalated</th>
                <th className="n">Avoidable</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.key}>
                  <td>{c.key}</td>
                  <td className="n">{c.tickets}</td>
                  <td className="n">{pct(c.escalationRate)}</td>
                  <td className="n">{c.avoidable}</td>
                  <td className="bar-cell">
                    <HBar value={c.avoidable} max={maxAvoid} tone="warn" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {cats.length >= 2 && (
            <p className="panel-note">
              {cats[0].key} and {cats[1].key} alone produce {pct((cats[0].avoidable + cats[1].avoidable) / Math.max(1, h.avoidable))} of
              all avoidable escalations, so that is where checklists pay off first.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "warn" }) {
  return (
    <div className={`kpi ${tone ?? ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-note">{note}</div>
    </div>
  );
}
