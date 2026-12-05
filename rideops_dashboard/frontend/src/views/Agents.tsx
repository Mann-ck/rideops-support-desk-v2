import { useMemo } from "react";
import type { Ticket } from "../data";
import { agentFlags, statsBy } from "../metrics";
import { hrs, num, pct } from "../fmt";

export function Agents({ tickets }: { tickets: Ticket[] }) {
  const team = useMemo(() => statsBy(tickets, () => "Team")[0], [tickets]);
  const rows = useMemo(() => statsBy(tickets, (t) => t.agent).sort((a, b) => b.tickets - a.tickets), [tickets]);
  if (!team) return null;

  const cell = (v: number | null, base: number | null, fmt: (x: number | null) => string, highIsBad = true) => {
    const off = v !== null && base !== null && base > 0 ? v / base : 1;
    const bad = highIsBad ? off >= 1.5 : off <= 0.6;
    return <td className={`n ${bad ? "warn-text strong" : ""}`}>{fmt(v)}</td>;
  };

  return (
    <div className="stack">
      <section className="lede">
        <p>
          The same work is handled very differently from agent to agent. This is for coaching, not ranking: an agent who escalates
          a lot needs the checklists, and an agent who closes fast but sees many reopens needs a confirmation step before closing.
          Speed on its own is not the goal.
        </p>
      </section>
      <section className="panel">
        <table className="table">
          <thead>
            <tr>
              <th>Agent</th>
              <th className="n">Tickets</th>
              <th className="n">Escalation rate</th>
              <th className="n">Sent back by eng</th>
              <th className="n">Bounced 2+ times</th>
              <th className="n">First close (L1)</th>
              <th className="n">Reopen rate</th>
              <th className="n">CSAT</th>
              <th className="n">Open now</th>
              <th>Worth a conversation</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="nowrap">{r.key}</td>
                <td className="n">{r.tickets}</td>
                {cell(r.escalationRate, team.escalationRate, (x) => pct(x))}
                {cell(r.avoidableShare, team.avoidableShare ? team.avoidableShare * 1.2 : null, (x) => pct(x))}
                {cell(r.pingPongShare, team.pingPongShare, (x) => pct(x))}
                {cell(r.medianFirstCloseL1, team.medianFirstCloseL1, hrs, false)}
                {cell(r.reopenRate, team.reopenRate, (x) => pct(x))}
                <td className="n">{num(r.csat, 2)}</td>
                <td className="n">{r.openNow}</td>
                <td className="small">{agentFlags(r, team).join("; ")}</td>
              </tr>
            ))}
            <tr className="total">
              <td>Team</td>
              <td className="n">{team.tickets}</td>
              <td className="n">{pct(team.escalationRate)}</td>
              <td className="n">{pct(team.avoidableShare)}</td>
              <td className="n">{pct(team.pingPongShare)}</td>
              <td className="n">{hrs(team.medianFirstCloseL1)}</td>
              <td className="n">{pct(team.reopenRate)}</td>
              <td className="n">{num(team.csat, 2)}</td>
              <td className="n">{team.openNow}</td>
              <td />
            </tr>
          </tbody>
        </table>
        <p className="panel-note">
          "Sent back by eng" is the share of an agent's escalations that engineering returned as config, how-to, missing detail, not
          reproducible or duplicate. "First close (L1)" is the median time to first close on tickets the agent never escalated.
          Highlighted cells are far from the team figure.
        </p>
      </section>
    </div>
  );
}
