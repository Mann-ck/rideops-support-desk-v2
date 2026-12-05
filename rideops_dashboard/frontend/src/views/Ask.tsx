import { useState } from "react";
import type { Ticket } from "../data";
import { ai } from "../ai";
import { useAi } from "../useAi";
import { AiError, AiPanel } from "../components/Ai";
import { type QueryResult, filterValues, runQuery } from "../query";

const EXAMPLES = [
  "Which agents have the highest reopen rate?",
  "How did escalations sent back change week by week?",
  "Which categories have the most tickets open now?",
  "CSAT for escalated tickets by tier",
];

interface Reply { question: string; answer: string; result: QueryResult | null }

export function Ask({ tickets }: { tickets: Ticket[] }) {
  const [question, setQuestion] = useState("");
  const reply = useAi<Reply>();

  const ask = (q: string) => {
    if (!q.trim() || reply.busy) return;
    setQuestion(q);
    reply.run(async () => {
      const plan = await ai("queryPlan", { question: q, values: filterValues(tickets) });
      if (!plan.answerable) return { question: q, answer: plan.reason || "The ticket data cannot answer that.", result: null };
      const result = runQuery(tickets, plan);
      // The table is still useful if the second call fails.
      const answer = await ai("explain", { question: q, result }).then((r) => r.answer, () => "Here are the computed figures (the written summary was not available).");
      return { question: q, answer, result };
    });
  };

  return (
    <div className="stack">
      <AiPanel title="Ask the ticket data" note="AI turns your question into a query. The figures are calculated by the dashboard, not by the AI, so check that the table matches what you meant.">
        <form
          className="ask-row"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <input className="input" value={question} maxLength={300} placeholder="Ask about tickets, escalations, agents, clients..." aria-label="Question" onChange={(e) => setQuestion(e.target.value)} />
          <button className="btn" disabled={reply.busy || !question.trim()}>
            {reply.busy ? "Working..." : "Ask"}
          </button>
        </form>
        <div className="chips">
          {EXAMPLES.map((e) => (
            <button key={e} className="btn ghost" disabled={reply.busy} onClick={() => ask(e)}>
              {e}
            </button>
          ))}
        </div>
        <AiError message={reply.error} />
      </AiPanel>

      {reply.data && (
        <section className="panel scroll-x">
          <div className="eyebrow">{reply.data.question}</div>
          <p className="ai-answer">{reply.data.answer}</p>
          {reply.data.result && (
            <>
              <h3>{reply.data.result.title}</h3>
              <table className="table">
                <thead>
                  <tr>
                    <th>Group</th>
                    <th className="n">Value</th>
                    <th className="n">Tickets counted (n)</th>
                  </tr>
                </thead>
                <tbody>
                  {reply.data.result.rows.map((r) => (
                    <tr key={r.label}>
                      <td>{r.label}</td>
                      <td className="n strong">{r.value}</td>
                      <td className="n">{r.n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="panel-note">Computed from {reply.data.result.scope}.</p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
