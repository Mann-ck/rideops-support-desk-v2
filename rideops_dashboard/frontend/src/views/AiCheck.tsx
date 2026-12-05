import { useMemo } from "react";
import type { Ticket } from "../data";
import { type Assist, type Duplicates, type Intake, ai } from "../ai";
import { useAi } from "../useAi";
import { AiError, AiPanel, CopyButton } from "../components/Ai";
import { duplicateCandidates } from "../similar";

export interface IntakeResult extends Intake { message: string; known: boolean }

/** Paste a raw client message: the AI sorts it and opens the matching check. */
export function IntakePanel({ tickets, onResult }: { tickets: Ticket[]; onResult: (r: IntakeResult) => void }) {
  const state = useAi<IntakeResult>();
  const { categories, knownIssues } = useMemo(() => {
    const counts = new Map<string, number>();
    tickets.forEach((t) => counts.set(t.description, (counts.get(t.description) ?? 0) + 1));
    return {
      categories: [...new Set(tickets.map((t) => t.category))].sort(),
      knownIssues: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([d]) => d),
    };
  }, [tickets]);

  const run = (message: string) =>
    state.run(async () => {
      const r = await ai("intake", { message, categories, knownIssues });
      if (!categories.includes(r.category)) throw new Error("The AI could not place this message. Pick the category by hand.");
      const known = tickets.some((t) => t.category === r.category && t.description === r.matchedIssue);
      const result = { ...r, message, known };
      onResult(result);
      return result;
    });

  return (
    <AiPanel title="New client message" note="Paste an email, WhatsApp or call notes. AI suggests category, priority and a reply, then opens the check.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const message = String(new FormData(e.currentTarget).get("message") ?? "").trim();
          if (message) run(message);
        }}
      >
        <textarea className="input" name="message" rows={4} maxLength={4000} aria-label="Client message" placeholder="e.g. Since this morning our night shift employees see the cab far away although it is at the gate..." />
        <button className="btn" disabled={state.busy}>
          {state.busy ? "Reading..." : "Triage message"}
        </button>
      </form>
      <AiError message={state.error} />
    </AiPanel>
  );
}

export function DuplicateFinder({ tickets, ticket, category, description, notes, before }: { tickets: Ticket[]; ticket: Ticket | null; category: string; description: string; notes: string; before: number }) {
  const candidates = useMemo(
    () => duplicateCandidates(tickets, { id: ticket?.id, category, text: description, clientName: ticket?.clientName }, before),
    [tickets, ticket, category, description, before],
  );
  const state = useAi<Duplicates>();
  const order = { same: 0, related: 1, different: 2 };

  const run = () =>
    state.run(async () => {
      const r = await ai("duplicates", {
        newTicket: { description, category, client: ticket?.clientName ?? "unknown", notes: notes.slice(0, 2000) },
        candidates: candidates.map(({ score: _score, engTicketId: _eng, ...c }) => c),
      });
      const ids = new Set(candidates.map((c) => c.id));
      return { ...r, matches: r.matches.filter((m) => ids.has(m.id)).sort((a, b) => order[a.verdict] - order[b.verdict]) };
    });

  return (
    <AiPanel
      title="Duplicate finder"
      note={`${candidates.length} escalation(s) from the previous 14 days are close enough to compare. This is a suggestion: open the engineering ticket before linking.`}
      action={
        <button className="btn" onClick={run} disabled={state.busy || !candidates.length}>
          {state.busy ? "Comparing..." : "Compare"}
        </button>
      }
    >
      <AiError message={state.error} />
      {state.data && (
        <>
          <p className="ai-answer">{state.data.advice}</p>
          <div className="scroll-x">
            <table className="table compact">
              <tbody>
                {state.data.matches.map((m) => {
                  const c = candidates.find((x) => x.id === m.id)!;
                  return (
                    <tr key={m.id}>
                      <td>
                        <span className={`match match-${m.verdict}`}>{m.verdict}</span>
                      </td>
                      <td className="mono">
                        {c.engTicketId || c.id}
                        <div className="muted-text">{c.id}</div>
                      </td>
                      <td>
                        {c.description}
                        <div className="muted-text">
                          {c.client} · {c.daysBefore} d earlier · {c.outcome}
                        </div>
                      </td>
                      <td>{m.why}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </AiPanel>
  );
}

interface AssistProps {
  ticket: Ticket | null;
  category: string;
  description: string;
  checks: { label: string; done: boolean }[];
  required: string[];
  answers: Record<string, string>;
  notes: string;
  ready: boolean;
  onNotes: (s: string) => void;
  onFill: (found: Record<string, string>) => void;
}

export function Assistant(p: AssistProps) {
  const state = useAi<Assist & { filled: string[] }>();

  const run = () =>
    state.run(async () => {
      const r = await ai(
        "assist",
        {
          ticket: { id: p.ticket?.id ?? "new", client: p.ticket?.clientName ?? "unknown", priority: p.ticket?.priority ?? "", category: p.category, issue: p.description },
          agentNotes: p.notes,
          checks: p.checks,
          requiredDetails: p.required,
          detailsAlreadyEntered: p.answers,
        },
        true,
      );
      // Only accept a value the AI can point to in the notes, and never overwrite what the agent typed.
      const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
      const found: Record<string, string> = {};
      for (const e of r.extracted) {
        if (p.required.includes(e.field) && !(p.answers[e.field] ?? "").trim() && flat(e.evidence) && flat(p.notes).includes(flat(e.evidence))) found[e.field] = e.value;
      }
      p.onFill(found);
      return { ...r, filled: Object.keys(found) };
    });

  return (
    <AiPanel
      title="Escalation assistant"
      note="Paste what the client sent and what you saw. AI fills in details it can quote from your notes, lists what to ask, and drafts both messages. Tick the checks yourself."
      action={
        <button className="btn" onClick={run} disabled={state.busy}>
          {state.busy ? "Working..." : state.data ? "Run again" : "Analyse and draft"}
        </button>
      }
    >
      <textarea className="input" rows={4} maxLength={4000} aria-label="Agent notes" placeholder="Client messages, call notes, IDs, times, what you already tried..." value={p.notes} onChange={(e) => p.onNotes(e.target.value)} />
      <AiError message={state.error} />
      {state.data && (
        <div className="stack ai-out">
          <p className="panel-note">
            {state.data.filled.length ? `Filled from your notes, please verify: ${state.data.filled.join("; ")}.` : "No new details could be quoted from the notes."}
          </p>
          {state.data.questions.length > 0 && (
            <div>
              <h3>Ask the client</h3>
              <ul>
                {state.data.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h3>Update for the client</h3>
            <pre className="note ai-note">{state.data.clientUpdate}</pre>
            <CopyButton text={state.data.clientUpdate} label="Copy client update" />
          </div>
          <div>
            <h3>Engineering note (AI draft)</h3>
            <pre className="note ai-note">{state.data.engineeringNote}</pre>
            <CopyButton text={state.data.engineeringNote} label={p.ready ? "Copy engineering note" : "Finish checks and details to copy"} disabled={!p.ready} />
            <span className="muted-text small"> Run again after changing checks or details.</span>
          </div>
        </div>
      )}
    </AiPanel>
  );
}
