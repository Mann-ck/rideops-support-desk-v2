import { useMemo, useState } from "react";
import type { Ticket } from "../data";
import {
  GROUP_SHORT,
  type OutcomeGroup,
  type Verdict,
  dataAsOf,
  issueHistory,
  outcomeGroup,
  recommend,
} from "../metrics";
import { CHECKLISTS, FALLBACK } from "../checklists";
import { day, hrs, stamp } from "../fmt";
import { aiAvailable, draftEscalationNote } from "../ai";

interface Props {
  tickets: Ticket[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

const VERDICT_TONE: Record<Verdict, string> = {
  duplicate: "tone-info",
  notEng: "tone-ok",
  gate: "tone-ink",
};

export function EscalationCheck({ tickets, selectedId, onSelect }: Props) {
  const asOf = useMemo(() => dataAsOf(tickets), [tickets]);
  const [query, setQuery] = useState("");
  const [manualCat, setManualCat] = useState("");
  const [manualDesc, setManualDesc] = useState("");

  const openL1 = useMemo(
    () => tickets.filter((t) => t.finalClosedAt === null && !/engineering/i.test(t.status)).sort((a, b) => a.createdAt - b.createdAt),
    [tickets],
  );
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return openL1;
    return tickets
      .filter((t) => t.id.toLowerCase().includes(q) || t.clientName.toLowerCase().includes(q) || t.description.toLowerCase().includes(q))
      .slice(0, 60);
  }, [query, tickets, openL1]);

  const categories = useMemo(() => [...new Set(tickets.map((t) => t.category))].sort(), [tickets]);
  const descriptions = useMemo(
    () => [...new Set(tickets.filter((t) => t.category === manualCat).map((t) => t.description))].sort(),
    [tickets, manualCat],
  );

  const selected = selectedId ? tickets.find((t) => t.id === selectedId) ?? null : null;
  const subject = selected
    ? { category: selected.category, description: selected.description }
    : manualCat && manualDesc
      ? { category: manualCat, description: manualDesc }
      : null;

  return (
    <div className="split">
      <aside className="panel picker">
        <h2>Ticket to check</h2>
        <input
          className="input"
          placeholder="Search ticket ID, client or issue"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="panel-note">
          {query ? `${matches.length} match${matches.length === 1 ? "" : "es"} (closed tickets replay the check as of the day they were raised)` : `${openL1.length} open tickets still with L1`}
        </p>
        <ul className="pick-list">
          {matches.map((t) => (
            <li key={t.id}>
              <button className={t.id === selectedId ? "pick active" : "pick"} onClick={() => onSelect(t.id)}>
                <span className="pick-top">
                  <span className="mono">{t.id}</span>
                  <span className={`pri pri-${t.priority}`}>{t.priority}</span>
                  {t.finalClosedAt !== null && <span className="tag">closed</span>}
                </span>
                <span className="pick-desc">{t.description}</span>
                <span className="pick-meta">
                  {t.clientName} · {t.agent}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="manual">
          <h3>Or check an issue by hand</h3>
          <select
            className="input"
            value={manualCat}
            onChange={(e) => {
              setManualCat(e.target.value);
              setManualDesc("");
              onSelect(null);
            }}
          >
            <option value="">Category</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <select
            className="input"
            value={manualDesc}
            disabled={!manualCat}
            onChange={(e) => {
              setManualDesc(e.target.value);
              onSelect(null);
            }}
          >
            <option value="">Issue</option>
            {descriptions.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
      </aside>

      <div className="stack">
        {subject ? (
          <CheckPanel
            key={(selected?.id ?? "") + subject.description}
            tickets={tickets}
            ticket={selected}
            category={subject.category}
            description={subject.description}
            before={selected && selected.finalClosedAt !== null ? selected.createdAt : asOf}
          />
        ) : (
          <section className="panel empty">
            <h2>Check a ticket before it goes to engineering</h2>
            <p>
              Pick an open ticket on the left. The check shows what happened the last times this exact issue came in, whether
              engineering is already working on it, what L1 should verify first, and builds the escalation note engineering
              needs so the ticket does not bounce back.
            </p>
          </section>
        )}
        <Backtest tickets={tickets} />
      </div>
    </div>
  );
}

function CheckPanel({
  tickets,
  ticket,
  category,
  description,
  before,
}: {
  tickets: Ticket[];
  ticket: Ticket | null;
  category: string;
  description: string;
  before: number;
}) {
  const h = useMemo(() => issueHistory(tickets, description, category, before, ticket?.id), [tickets, description, category, before, ticket]);
  const list = CHECKLISTS[category] ?? FALLBACK;
  const rec = recommend(h, !!list.notEng);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);

  // AI draft state
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCopied, setAiCopied] = useState(false);

  const missing = list.required.filter((r) => !(answers[r] ?? "").trim());
  const checksDone = list.checks.filter((c) => done[c]).length;
  const ready = missing.length === 0 && checksDone === list.checks.length;
  const decided = h.groups.fixed + h.groups.l1 + h.groups.info + h.groups.known;
  const order: OutcomeGroup[] = ["fixed", "l1", "info", "known", "pending"];

  const structuredNote = [
    `Escalation: ${ticket ? ticket.id : "(new ticket)"} | ${category}`,
    ticket ? `Client: ${ticket.clientName} (${ticket.tier}) | Priority: ${ticket.priority} | Raised: ${stamp(ticket.createdAt)}` : "",
    `Issue: ${description}`,
    "",
    "L1 checks done:",
    ...list.checks.map((c) => `  [${done[c] ? "x" : " "}] ${c}`),
    "",
    "Details for engineering:",
    ...list.required.map((r) => `  - ${r}: ${(answers[r] ?? "").trim() || "MISSING"}`),
    h.recent.length ? `\nRelated recent escalations: ${h.recent.map((r) => r.engTicketId || r.id).join(", ")}` : "",
  ]
    .filter((l) => l !== "")
    .join("\n");

  const copy = async (text: string, setCopiedFlag: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 1500);
    } catch {
      setCopiedFlag(false);
    }
  };

  const draftWithAI = async () => {
    setAiDrafting(true);
    setAiError(null);
    setAiNote(null);
    try {
      const note = await draftEscalationNote({
        ticketId: ticket?.id ?? "(new ticket)",
        clientName: ticket?.clientName ?? "unknown",
        tier: ticket?.tier ?? "",
        priority: ticket?.priority ?? "",
        raisedAt: ticket ? stamp(ticket.createdAt) : "",
        category,
        description,
        checks: list.checks.map((c) => ({ label: c, done: !!done[c] })),
        details: list.required.map((r) => ({ label: r, value: (answers[r] ?? "").trim() })),
        recentEscalations: h.recent.slice(0, 4).map((r) => ({ id: r.engTicketId || r.id, outcome: r.outcome })),
        timesSeenBefore: h.seen,
        timesSolvedAtL1: h.solvedAtL1,
      });
      setAiNote(note);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiDrafting(false);
    }
  };

  return (
    <>
      <section className="panel">
        <div className="ticket-head">
          <div>
            <div className="eyebrow">{category}</div>
            <h2 className="ticket-title">{description}</h2>
            {ticket && (
              <div className="muted-text">
                <span className="mono">{ticket.id}</span> · {ticket.clientName} ({ticket.tier}) · {ticket.priority} · raised{" "}
                {stamp(ticket.createdAt)} · {ticket.agent} · {ticket.status}
              </div>
            )}
          </div>
        </div>
        <div className={`verdict ${VERDICT_TONE[rec.verdict]}`}>
          <div className="verdict-title">{rec.title}</div>
          <div>{rec.reason}</div>
          {list.notEng && <div className="verdict-extra">{list.notEng}</div>}
        </div>
        {ticket && ticket.finalClosedAt !== null && (
          <div className="replay">
            Replay of a closed ticket, using only history before {day(before)}. What actually happened:{" "}
            <b>{ticket.escalated ? `escalated, ${ticket.engOutcome || "no verdict"}, ${ticket.engHandoffs} handoff(s)` : "solved at L1"}</b>, closed after{" "}
            {hrs((ticket.finalClosedAt - ticket.createdAt) / 3_600_000)}.
          </div>
        )}
      </section>

      <div className="grid-2">
        <section className="panel">
          <h2>History of this issue</h2>
          <dl className="facts">
            <div>
              <dt>Seen before</dt>
              <dd>{h.seen}</dd>
            </div>
            <div>
              <dt>Solved at L1</dt>
              <dd>
                {h.solvedAtL1} <span className="muted-text">median {hrs(h.medianCloseL1)}</span>
              </dd>
            </div>
            <div>
              <dt>Escalated</dt>
              <dd>
                {h.escalated} <span className="muted-text">median {hrs(h.medianCloseEsc)}</span>
              </dd>
            </div>
          </dl>
          {h.escalated > 0 && (
            <>
              <div className="seg" aria-label="Escalation outcomes">
                {order.map((g) =>
                  h.groups[g] ? <span key={g} className={`seg-${g}`} style={{ flex: h.groups[g] }} title={`${GROUP_SHORT[g]}: ${h.groups[g]}`} /> : null,
                )}
              </div>
              <ul className="legend">
                {order.map((g) =>
                  h.groups[g] ? (
                    <li key={g}>
                      <i className={`seg-${g}`} /> {GROUP_SHORT[g]} {h.groups[g]}
                    </li>
                  ) : null,
                )}
              </ul>
              <p className="panel-note">
                {decided ? `Engineering fixed ${h.groups.fixed} of ${decided} escalations with a verdict.` : "No verdicts yet."}
              </p>
            </>
          )}
          {h.recent.length > 0 && (
            <>
              <h3>Escalated in the last 14 days</h3>
              <table className="table compact">
                <tbody>
                  {h.recent.slice(0, 6).map((r) => (
                    <tr key={r.id}>
                      <td className="mono">{r.engTicketId || "n/a"}</td>
                      <td className="mono muted-text">{r.id}</td>
                      <td>{day(r.createdAt)}</td>
                      <td className={r.stillOpen ? "warn-text" : ""}>{r.outcome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>

        <section className="panel">
          <h2>Before escalating</h2>
          <h3>
            Check at L1 <span className="muted-text">{checksDone}/{list.checks.length}</span>
          </h3>
          <ul className="checks">
            {list.checks.map((c) => (
              <li key={c}>
                <label>
                  <input type="checkbox" checked={!!done[c]} onChange={(e) => setDone({ ...done, [c]: e.target.checked })} />
                  {c}
                </label>
              </li>
            ))}
          </ul>
          <h3>
            Engineering will need <span className="muted-text">{list.required.length - missing.length}/{list.required.length}</span>
          </h3>
          <div className="fields">
            {list.required.map((r) => (
              <label key={r} className="field">
                <span>{r}</span>
                <input className="input" value={answers[r] ?? ""} onChange={(e) => setAnswers({ ...answers, [r]: e.target.value })} />
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Structured escalation note */}
      <section className="panel">
        <div className="note-head">
          <h2>Escalation note</h2>
          <span className={ready ? "ok-text" : "warn-text"}>
            {ready ? "Ready to send" : `Not ready: ${list.checks.length - checksDone} check(s) and ${missing.length} detail(s) left`}
          </span>
          <button className="btn" onClick={() => copy(structuredNote, setCopied)} disabled={!ready}>
            {copied ? "Copied" : "Copy note"}
          </button>
        </div>
        <pre className="note">{structuredNote}</pre>
      </section>

      {/* AI-drafted note */}
      <section className="panel ai-panel">
        <div className="note-head">
          <h2>
            <span className="ai-badge">AI</span>
            Draft with AI
          </h2>
          {!aiAvailable() ? (
            <span className="muted-text" style={{ fontSize: 12.5 }}>
              Add <code>VITE_GROQ_API_KEY=gsk_…</code> to <code>.env.local</code> to enable
            </span>
          ) : (
            <button className="btn" onClick={draftWithAI} disabled={aiDrafting}>
              {aiDrafting ? "Drafting…" : aiNote ? "Re-draft" : "Draft note"}
            </button>
          )}
        </div>
        <p className="panel-note" style={{ marginBottom: 8 }}>
          Sends the ticket details, your filled-in checks and history to Groq (Llama 3.3 70B). Review and edit before sending — the AI
          cannot see the actual RideOps system, only what is in this ticket and the data file.
        </p>
        {aiError && <div className="verdict tone-warn" style={{ marginBottom: 8 }}><div className="verdict-title">Error</div><div>{aiError}</div></div>}
        {aiNote && (
          <>
            <pre className="note ai-note">{aiNote}</pre>
            <div style={{ marginTop: 8, display: "flex", gap: 10, alignItems: "center" }}>
              <button className="btn ghost" onClick={() => copy(aiNote, setAiCopied)}>
                {aiCopied ? "Copied" : "Copy AI note"}
              </button>
              <span className="muted-text" style={{ fontSize: 12 }}>Always review before sending.</span>
            </div>
          </>
        )}
      </section>
    </>
  );
}

/**
 * Evidence panel: replays every past escalation using only what was known on the day it was raised.
 */
function Backtest({ tickets }: { tickets: Ticket[] }) {
  const r = useMemo(() => {
    let esc = 0;
    let dup = 0;
    let dupShown = 0;
    let gateable = 0;
    let fixedShownRelated = 0;
    const byOutcome: Record<OutcomeGroup, number> = { fixed: 0, l1: 0, info: 0, known: 0, pending: 0 };
    const prior = { withHist: 0, withHistBounced: 0, mostlyFixed: 0, mostlyFixedBounced: 0 };
    for (const t of tickets) {
      if (!t.escalated) continue;
      esc++;
      const g = outcomeGroup(t);
      byOutcome[g]++;
      const h = issueHistory(tickets, t.description, t.category, t.createdAt, t.id);
      if (g === "known") {
        dup++;
        if (h.recent.length) dupShown++;
      }
      if (g === "fixed" && h.recent.length) fixedShownRelated++;
      if (g === "l1" || g === "info") gateable++;
      const decided = h.groups.fixed + h.groups.l1 + h.groups.info + h.groups.known;
      if (decided >= 4 && g !== "pending") {
        prior.withHist++;
        const bounced = g !== "fixed";
        if (bounced) prior.withHistBounced++;
        if (h.groups.fixed / decided >= 0.5) {
          prior.mostlyFixed++;
          if (bounced) prior.mostlyFixedBounced++;
        }
      }
    }
    return { esc, dup, dupShown, gateable, fixedShownRelated, byOutcome, prior };
  }, [tickets]);

  const base = r.prior.withHist ? r.prior.withHistBounced / r.prior.withHist : 0;
  const mf = r.prior.mostlyFixed ? r.prior.mostlyFixedBounced / r.prior.mostlyFixed : 0;

  return (
    <section className="panel">
      <h2>Why the check works the way it does</h2>
      <p className="panel-note">Every past escalation replayed with only the history available on the day it was raised.</p>
      <table className="table">
        <tbody>
          <tr>
            <td>Escalations engineering sent back for config, how-to, missing detail or not reproducible</td>
            <td className="n strong">{r.gateable} of {r.esc}</td>
            <td className="small">These are what the checks and required details are for.</td>
          </tr>
          <tr>
            <td>Duplicates where the check would have shown a related escalation from the last 14 days</td>
            <td className="n strong">{r.dupShown} of {r.dup}</td>
            <td className="small">
              It also shows a related ticket on {r.fixedShownRelated} escalations that were real bugs, so it asks the agent to compare, it
              does not block.
            </td>
          </tr>
          <tr>
            <td>Bounce rate when the issue had mostly been fixed by engineering before, vs all issues with history</td>
            <td className="n strong">
              {Math.round(mf * 100)}% vs {Math.round(base * 100)}%
            </td>
            <td className="small">
              Past outcomes for the same issue text do not predict the next one, so the check does not guess. It fixes the process
              instead.
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}
