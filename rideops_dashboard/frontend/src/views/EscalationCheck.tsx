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
import { CopyButton } from "../components/Ai";
import { Assistant, DuplicateFinder, IntakePanel, type IntakeResult } from "./AiCheck";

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
  const [intake, setIntake] = useState<IntakeResult | null>(null);

  const useIntake = (r: IntakeResult) => {
    setIntake(r);
    onSelect(null);
    setManualCat(r.category);
    setManualDesc(r.known ? r.matchedIssue : r.summary);
  };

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
        {selectedId && (
          <button
            className="btn ghost new-message"
            onClick={() => {
              onSelect(null);
              setManualCat("");
              setManualDesc("");
              setIntake(null);
            }}
          >
            New client message
          </button>
        )}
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
            {manualDesc && !descriptions.includes(manualDesc) && <option>{manualDesc}</option>}
            {descriptions.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </div>
      </aside>

      <div className="stack">
        {!selected && <IntakePanel tickets={tickets} onResult={useIntake} />}
        {intake && !selected && manualCat === intake.category && (
          <section className="panel ai-panel">
            <h2>
              Suggested: {intake.category} · {intake.priority}
            </h2>
            <p>{intake.priorityReason}</p>
            <p className="panel-note">{intake.known ? "Matched to a known issue, so its history is shown below." : "No known issue matched, so there is no exact history for it."}</p>
            <h3>Reply to the client</h3>
            <pre className="note ai-note">{intake.clientReply}</pre>
            <CopyButton text={intake.clientReply} label="Copy reply" />
          </section>
        )}
        {subject ? (
          <CheckPanel
            key={(selected?.id ?? "") + subject.category + subject.description + (!selected && intake ? intake.message : "")}
            tickets={tickets}
            ticket={selected}
            category={subject.category}
            description={subject.description}
            initialNotes={!selected && intake ? intake.message : ""}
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
  initialNotes,
}: {
  tickets: Ticket[];
  ticket: Ticket | null;
  category: string;
  description: string;
  before: number;
  initialNotes: string;
}) {
  const h = useMemo(() => issueHistory(tickets, description, category, before, ticket?.id), [tickets, description, category, before, ticket]);
  const list = CHECKLISTS[category] ?? FALLBACK;
  const rec = recommend(h, !!list.notEng);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});

  const [notes, setNotes] = useState(initialNotes);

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

      <Assistant
        ticket={ticket}
        category={category}
        description={description}
        checks={list.checks.map((c) => ({ label: c, done: !!done[c] }))}
        required={list.required}
        answers={answers}
        notes={notes}
        ready={ready}
        onNotes={setNotes}
        onFill={(found) => setAnswers((prev) => ({ ...found, ...Object.fromEntries(Object.entries(prev).filter(([, v]) => v.trim())) }))}
      />
      <DuplicateFinder tickets={tickets} ticket={ticket} category={category} description={description} notes={notes} before={before} />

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
          <CopyButton text={structuredNote} label="Copy note" disabled={!ready} />
        </div>
        <pre className="note">{structuredNote}</pre>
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
