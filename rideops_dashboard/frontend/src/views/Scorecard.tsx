import { useEffect, useMemo, useState } from "react";
import type { Ticket } from "../data";
import { TARGETS, type WeekRow, weeklyScorecard } from "../metrics";
import { WeekChart } from "../components/Charts";
import { day, hrs, num, pct } from "../fmt";
import { type Briefing, ai } from "../ai";
import { useAi } from "../useAi";
import { AiError, AiPanel, CopyButton } from "../components/Ai";

interface Metric {
  key: keyof WeekRow;
  label: string;
  role: string;
  target: number;
  fmt: (x: number | null) => string;
  lowerIsBetter: boolean;
}

const METRICS: Metric[] = [
  { key: "openAtEnd", label: "Open tickets at week end", role: "Outcome (the number leadership tracks)", target: TARGETS.openAtEnd, fmt: (x) => num(x, 0), lowerIsBetter: true },
  { key: "avoidableShare", label: "Escalations sent back or duplicate", role: "Main driver", target: TARGETS.avoidableShare, fmt: (x) => pct(x), lowerIsBetter: true },
  { key: "pingPongShare", label: "Escalations bounced 2+ times", role: "Driver", target: TARGETS.pingPongShare, fmt: (x) => pct(x), lowerIsBetter: true },
  { key: "medianCloseEsc", label: "Median close time, escalated", role: "Driver", target: TARGETS.medianCloseEsc, fmt: hrs, lowerIsBetter: true },
  { key: "reopenRate", label: "Closed tickets later reopened", role: "Guardrail", target: TARGETS.reopenRate, fmt: (x) => pct(x), lowerIsBetter: true },
  { key: "csat", label: "Average CSAT of tickets closed", role: "Guardrail", target: TARGETS.csat, fmt: (x) => num(x, 2), lowerIsBetter: false },
];

export function Scorecard({ tickets }: { tickets: Ticket[] }) {
  const weeks = useMemo(() => weeklyScorecard(tickets), [tickets]);
  const meets = (m: Metric, v: number | null) => (v === null ? null : m.lowerIsBetter ? v <= m.target : v >= m.target);

  const [chosen, setChosen] = useState<number | null>(null);
  const briefing = useAi<Briefing>();
  // Default to the most recent complete week.
  const latest = weeks.reduce((best, w, i) => (!w.partial ? i : best), -1);
  const selectedIdx = chosen ?? latest;
  const week: WeekRow | undefined = weeks[selectedIdx];
  const prev: WeekRow | undefined = weeks[selectedIdx - 1];

  const facts = week && {
    weekOf: day(week.weekStart),
    partialWeek: week.partial,
    ticketsRaised: week.created,
    escalated: week.escalated,
    metrics: METRICS.map((m) => {
      const v = week[m.key] as number | null;
      return {
        metric: m.label,
        value: m.fmt(v),
        previousWeek: prev ? m.fmt(prev[m.key] as number | null) : "n/a",
        target: `${m.lowerIsBetter ? "at most" : "at least"} ${m.fmt(m.target)}`,
        onTarget: meets(m, v) === null ? "unknown" : meets(m, v) ? "yes" : "no",
      };
    }),
  };
  const factsKey = JSON.stringify(facts);

  // Automation: the briefing for the selected week writes itself.
  useEffect(() => {
    briefing.reset();
    if (facts) briefing.run(() => ai("briefing", facts));
    // factsKey covers everything the call depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [factsKey]);

  const text = briefing.data
    ? [briefing.data.headline, briefing.data.summary, ...briefing.data.watch.map((w) => `Watch: ${w.metric}. ${w.why}`), ...briefing.data.actions.map((a) => `Action: ${a}`)].join("\n")
    : "";

  return (
    <div className="stack">
      <section className="lede">
        <p>
          Success means the open number falls because tickets stop waiting in the escalation loop, not because tickets are closed
          early. One outcome, three drivers support can act on, and two guardrails so the number cannot be gamed. Reviewed every
          Monday for the week before.
        </p>
      </section>

      <section className="panel">
        <h2>Open tickets at week end</h2>
        <WeekChart
          kind="line"
          width={1300}
          height={220}
          valueLabel="Open"
          subLabel="Of which escalated"
          target={TARGETS.openAtEnd}
          targetLabel={`target ${TARGETS.openAtEnd}`}
          points={weeks.map((w) => ({ label: day(w.weekStart), value: w.openAtEnd, sub: w.openEscAtEnd, muted: w.partial }))}
        />
      </section>

      <AiPanel
        title="Weekly briefing for leadership"
        note="Written automatically from the six scorecard figures below. Only those totals are sent to the AI. Check it against the table before forwarding."
        action={
          <div className="toolbar">
            <select className="input narrow" aria-label="Week" value={selectedIdx} onChange={(e) => setChosen(Number(e.target.value))}>
              {weeks.map((w, i) => (
                <option key={w.weekStart} value={i}>
                  Week of {day(w.weekStart)}
                  {w.partial ? " (partial)" : ""}
                </option>
              ))}
            </select>
            <button className="btn" disabled={briefing.busy || !facts} onClick={() => facts && briefing.run(() => ai("briefing", facts, true))}>
              {briefing.busy ? "Writing..." : "Re-write"}
            </button>
          </div>
        }
      >
        <AiError message={briefing.error} />
        {briefing.data && (
          <div className="ai-digest">
            <p className="strong">{briefing.data.headline}</p>
            <p>{briefing.data.summary}</p>
            <ul>
              {briefing.data.watch.map((w) => (
                <li key={w.metric}>
                  <b>{w.metric}:</b> {w.why}
                </li>
              ))}
            </ul>
            <h3>This week</h3>
            <ul>
              {briefing.data.actions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
            <CopyButton text={text} label="Copy briefing" />
          </div>
        )}
      </AiPanel>

      <section className="panel scroll-x">
        <table className="table scorecard">
          <thead>
            <tr>
              <th>Measure</th>
              <th>Target</th>
              {weeks.map((w, i) => (
                <th
                  key={w.weekStart}
                  className={`n ${w.partial ? "muted-text" : ""} ${i === selectedIdx ? "week-selected" : ""}`}
                >
                  {day(w.weekStart)}
                  {w.partial ? "*" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {METRICS.map((m) => (
              <tr key={m.key}>
                <td>
                  <div>{m.label}</div>
                  <div className="muted-text small">{m.role}</div>
                </td>
                <td className="n">
                  {m.lowerIsBetter ? "≤ " : "≥ "}
                  {m.fmt(m.target)}
                </td>
                {weeks.map((w) => {
                  const v = w[m.key] as number | null;
                  const ok = meets(m, v);
                  return (
                    <td key={w.weekStart} className={`n ${ok === false ? "miss" : ok ? "hit" : ""}`}>
                      {m.fmt(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="context">
              <td>
                <div>Tickets raised</div>
                <div className="muted-text small">Context, not a target</div>
              </td>
              <td />
              {weeks.map((w) => (
                <td key={w.weekStart} className="n">
                  {w.created}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <p className="panel-note">
          * partial week. Escalation measures use tickets raised that week; reopen rate uses tickets first closed that week; close
          time and CSAT use tickets finally closed that week. Targets are a first proposal for this quarter: open tickets back to
          about the July level, and half the current rate of escalations engineering sends back.
        </p>
      </section>
    </div>
  );
}
