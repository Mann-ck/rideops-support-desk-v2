import { useMemo, useState } from "react";
import type { Ticket } from "../data";
import { TARGETS, type WeekRow, weeklyScorecard } from "../metrics";
import { WeekChart } from "../components/Charts";
import { day, hrs, num, pct } from "../fmt";
import { aiAvailable, draftWeeklyDigest } from "../ai";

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

export function Scorecard({ tickets }: { tickets: Ticket[]; onAiReady?: () => void }) {
  const weeks = useMemo(() => weeklyScorecard(tickets), [tickets]);
  const meets = (m: Metric, v: number | null) => (v === null ? null : m.lowerIsBetter ? v <= m.target : v >= m.target);

  // Re-check aiAvailable on every render so the button appears as soon as the key is saved
  const hasAi = aiAvailable();

  // AI digest state — keyed by week index so each week gets its own digest
  const [digestWeekIdx, setDigestWeekIdx] = useState<number | null>(null);
  const [digesting, setDigesting] = useState(false);
  const [digest, setDigest] = useState<string | null>(null);
  const [digestError, setDigestError] = useState<string | null>(null);

  // Default to the most recent complete week
  const latestCompleteIdx = weeks.reduce((best, w, i) => (!w.partial ? i : best), -1);
  const selectedIdx = digestWeekIdx ?? latestCompleteIdx;
  const selectedWeek: WeekRow | undefined = weeks[selectedIdx];
  const prevWeek: WeekRow | undefined = selectedIdx > 0 ? weeks[selectedIdx - 1] : undefined;

  const runDigest = async () => {
    if (!selectedWeek) return;
    setDigesting(true);
    setDigest(null);
    setDigestError(null);
    try {
      const text = await draftWeeklyDigest({
        weekLabel: day(selectedWeek.weekStart),
        openAtEnd: selectedWeek.openAtEnd,
        openTarget: TARGETS.openAtEnd,
        avoidableShare: selectedWeek.avoidableShare,
        avoidableTarget: TARGETS.avoidableShare,
        pingPongShare: selectedWeek.pingPongShare,
        pingPongTarget: TARGETS.pingPongShare,
        medianCloseEsc: selectedWeek.medianCloseEsc,
        medianCloseTarget: TARGETS.medianCloseEsc,
        reopenRate: selectedWeek.reopenRate,
        reopenTarget: TARGETS.reopenRate,
        csat: selectedWeek.csat,
        csatTarget: TARGETS.csat,
        created: selectedWeek.created,
        escalated: selectedWeek.escalated,
        prevOpenAtEnd: prevWeek?.openAtEnd ?? null,
      });
      setDigest(text);
    } catch (e) {
      setDigestError(e instanceof Error ? e.message : String(e));
    } finally {
      setDigesting(false);
    }
  };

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

      {/* AI Weekly Digest */}
      <section className="panel ai-panel">
        <div className="note-head">
          <h2>
            <span className="ai-badge">AI</span>
            Weekly digest for leadership
          </h2>
          {!hasAi ? (
            <span className="muted-text" style={{ fontSize: 12.5 }}>
              Click <b>AI · Enable</b> in the top bar to activate
            </span>
          ) : (
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <select
                className="input"
                style={{ width: "auto" }}
                value={selectedIdx}
                onChange={(e) => {
                  setDigestWeekIdx(Number(e.target.value));
                  setDigest(null);
                  setDigestError(null);
                }}
              >
                {weeks.map((w, i) => (
                  <option key={w.weekStart} value={i}>
                    {day(w.weekStart)}{w.partial ? " (partial)" : ""}
                  </option>
                ))}
              </select>
              <button className="btn" onClick={runDigest} disabled={digesting || !selectedWeek}>
                {digesting ? "Writing…" : digest ? "Re-write" : "Write digest"}
              </button>
            </div>
          )}
        </div>
        <p className="panel-note" style={{ marginBottom: 8 }}>
          Sends that week's six scorecard metrics to Groq (GPT-OSS 120B) and gets back a 4-sentence plain-English summary for Ritika's
          Monday review. No ticket content leaves the browser — only the aggregated numbers.
        </p>
        {digestError && (
          <div className="verdict tone-warn" style={{ marginBottom: 8 }}>
            <div className="verdict-title">Error</div>
            <div>{digestError}</div>
          </div>
        )}
        {digest && (
          <div className="ai-digest">
            <p>{digest}</p>
          </div>
        )}
      </section>

      <section className="panel scroll-x">
        <table className="table scorecard">
          <thead>
            <tr>
              <th>Measure</th>
              <th>Target</th>
              {weeks.map((w, i) => (
                <th
                  key={w.weekStart}
                  className={`n ${w.partial ? "muted-text" : ""} ${i === selectedIdx && hasAi ? "week-selected" : ""}`}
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
