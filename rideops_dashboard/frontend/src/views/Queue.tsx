import { useMemo, useState } from "react";
import type { Ticket } from "../data";
import { openQueue } from "../metrics";
import { type QueuePlan, ai } from "../ai";
import { useAi } from "../useAi";
import { AiError, AiPanel, CopyButton } from "../components/Ai";

export function Queue({ tickets, onCheck }: { tickets: Ticket[]; onCheck: (id: string) => void }) {
  const all = useMemo(() => openQueue(tickets), [tickets]);
  const [where, setWhere] = useState<"all" | "l1" | "eng">("all");
  const [agent, setAgent] = useState("");
  const agents = useMemo(() => [...new Set(all.map((q) => q.t.agent))].sort(), [all]);

  const rows = all.filter(
    (q) =>
      (where === "all" || (where === "eng" ? /engineering/i.test(q.t.status) : !/engineering/i.test(q.t.status))) &&
      (!agent || q.t.agent === agent),
  );
  const plan = useAi<QueuePlan>();
  const top = rows.slice(0, 8);
  const runPlan = () =>
    plan.run(async () => {
      const r = await ai("queuePlan", {
        tickets: top.map(({ t, ageDays, reasons }) => ({ id: t.id, issue: t.description, category: t.category, client: t.clientName, priority: t.priority, status: t.status, ageDays: Math.round(ageDays * 10) / 10, handoffs: t.engHandoffs, engineeringVerdict: t.engOutcome, flags: reasons })),
      });
      return { items: r.items.filter((i) => all.some((q) => q.t.id === i.id)) };
    });

  const withEng = all.filter((q) => /engineering/i.test(q.t.status)).length;
  const stale = all.filter((q) => q.reasons.includes("With engineering over 3 days")).length;
  const bounced = all.filter((q) => q.t.engHandoffs >= 2).length;

  return (
    <div className="stack">
      <section className="lede">
        <p>
          <b>{all.length}</b> tickets are open. <b>{withEng}</b> are with engineering, <b>{stale}</b> of them for more than 3
          days, and <b>{bounced}</b> open tickets have already bounced between L1 and engineering at least twice. Sorted by risk:
          age, priority, time with engineering and bounces.
        </p>
      </section>
      <AiPanel
        title="Today's action plan"
        note="For the 8 riskiest tickets in the current filter: a next step for the owner and a client update to review and send."
        action={
          <button className="btn" onClick={runPlan} disabled={plan.busy || !top.length}>
            {plan.busy ? "Planning..." : "Plan my day"}
          </button>
        }
      >
        <AiError message={plan.error} />
        {plan.data && (
          <div className="scroll-x">
            <table className="table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Next action</th>
                  <th>Client update</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {plan.data.items.map((i) => {
                  const q = all.find((x) => x.t.id === i.id)!;
                  return (
                    <tr key={i.id}>
                      <td className="mono">
                        {i.id}
                        <div className="muted-text">{q.t.agent}</div>
                      </td>
                      <td>{i.nextAction}</td>
                      <td>{i.clientUpdate}</td>
                      <td>
                        <CopyButton text={i.clientUpdate} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </AiPanel>
      <section className="panel scroll-x">
        <div className="toolbar">
          <div className="seg-btns" role="group" aria-label="Who has the ticket">
            {(["all", "l1", "eng"] as const).map((w) => (
              <button key={w} className={where === w ? "active" : ""} onClick={() => setWhere(w)}>
                {w === "all" ? "All open" : w === "l1" ? "With L1" : "With engineering"}
              </button>
            ))}
          </div>
          <select className="input narrow" value={agent} onChange={(e) => setAgent(e.target.value)}>
            <option value="">All agents</option>
            {agents.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <span className="muted-text">{rows.length} shown</span>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Ticket</th>
              <th className="n">Age</th>
              <th>Pri</th>
              <th>Issue</th>
              <th>Client</th>
              <th>Agent</th>
              <th>Status</th>
              <th>Why it is near the top</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map(({ t, ageDays, reasons }) => (
              <tr key={t.id}>
                <td className="mono">{t.id}</td>
                <td className={`n ${ageDays > 5 ? "warn-text" : ""}`}>{ageDays.toFixed(1)} d</td>
                <td>
                  <span className={`pri pri-${t.priority}`}>{t.priority}</span>
                </td>
                <td>
                  <div>{t.description}</div>
                  <div className="muted-text small">{t.category}</div>
                </td>
                <td>
                  {t.clientName}
                  <div className="muted-text small">{t.tier}</div>
                </td>
                <td className="nowrap">{t.agent}</td>
                <td className="small">{t.status.replace("Open - ", "")}</td>
                <td className="small">{reasons.join(", ") || "Age"}</td>
                <td>
                  {!/engineering/i.test(t.status) && (
                    <button className="btn ghost" onClick={() => onCheck(t.id)}>
                      Check
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
