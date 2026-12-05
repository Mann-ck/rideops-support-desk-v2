import { useEffect, useMemo, useState } from "react";
import { type Ticket, parseTickets } from "./data";
import { dataAsOf } from "./metrics";
import { day } from "./fmt";
import { Overview } from "./views/Overview";
import { EscalationCheck } from "./views/EscalationCheck";
import { Queue } from "./views/Queue";
import { Agents } from "./views/Agents";
import { Scorecard } from "./views/Scorecard";
import { aiAvailable, saveKey, getKey } from "./ai";

type Tab = "diagnosis" | "check" | "queue" | "agents" | "scorecard";
const TABS: { id: Tab; label: string; who: string }[] = [
  { id: "diagnosis", label: "Diagnosis", who: "Why open tickets are rising" },
  { id: "check", label: "Escalation check", who: "For L1 agents, before escalating" },
  { id: "queue", label: "Open queue", who: "For the support lead, daily" },
  { id: "agents", label: "Agents", who: "For the support lead, coaching" },
  { id: "scorecard", label: "Weekly scorecard", who: "For the head of operations" },
];

const tabFromHash = (): Tab => {
  const h = window.location.hash.replace("#", "").split("/")[0] as Tab;
  return TABS.some((t) => t.id === h) ? h : "diagnosis";
};

export function App() {
  const [csv, setCsv] = useState<string | null>(null);
  const [source, setSource] = useState("bundled ticket file");
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [selected, setSelected] = useState<string | null>(null);
  const [aiReady, setAiReady] = useState(aiAvailable());
  const [keyInput, setKeyInput] = useState("");
  const [showKeyInput, setShowKeyInput] = useState(false);

  useEffect(() => {
    import("./data/tickets.csv?raw").then((m) => setCsv(m.default)).catch(() => setCsv(""));
    const onHash = () => setTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const parsed = useMemo(() => (csv === null ? null : parseTickets(csv)), [csv]);
  const tickets: Ticket[] = parsed?.tickets ?? [];

  const go = (t: Tab) => {
    window.location.hash = t;
    setTab(t);
  };

  const upload = async (f: File | undefined) => {
    if (!f) return;
    setCsv(await f.text());
    setSource(f.name);
    setSelected(null);
  };

  const submitKey = () => {
    const k = keyInput.trim();
    if (!k) return;
    saveKey(k);
    setAiReady(aiAvailable());
    setShowKeyInput(false);
    setKeyInput("");
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          RideOps <span className="brand-sub">Support Desk</span>
        </div>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? "tab active" : "tab"} onClick={() => go(t.id)} title={t.who}>
              {t.label}
            </button>
          ))}
        </nav>

        {/* AI key status */}
        {!aiReady && !showKeyInput && (
          <button className="ai-key-btn" onClick={() => setShowKeyInput(true)} title="Enable AI features">
            <span className="ai-badge">AI</span> Enable
          </button>
        )}
        {showKeyInput && (
          <div className="ai-key-input">
            <input
              className="ai-key-field"
              type="password"
              placeholder="Paste Groq API key (gsk_…)"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && submitKey()}
              autoFocus
            />
            <button className="ai-key-save" onClick={submitKey}>Save</button>
            <button className="ai-key-cancel" onClick={() => setShowKeyInput(false)}>✕</button>
          </div>
        )}
        {aiReady && (
          <span className="ai-key-active" title={`Key: ${getKey().slice(0, 8)}…`}>
            <span className="ai-badge">AI</span> Active
          </span>
        )}

        <label className="upload">
          <input type="file" accept=".csv,text/csv" onChange={(e) => upload(e.target.files?.[0])} />
          Load CSV
        </label>
      </header>

      <main className="main">
        <div className="page-head">
          <h1>{TABS.find((t) => t.id === tab)?.label}</h1>
          <span className="muted-text">
            {TABS.find((t) => t.id === tab)?.who}
            {tickets.length > 0 && ` · ${tickets.length.toLocaleString()} tickets from ${source}, as of ${day(dataAsOf(tickets))}`}
            {parsed && parsed.skipped > 0 && ` · ${parsed.skipped} rows skipped`}
          </span>
        </div>

        {parsed === null && <p className="muted-text">Loading tickets...</p>}
        {parsed?.error && (
          <section className="panel empty">
            <h2>No ticket data</h2>
            <p>{parsed.error} Use "Load CSV" at the top right to open rideops_support_tickets.csv.</p>
          </section>
        )}
        {tickets.length > 0 && (
          <>
            {tab === "diagnosis" && <Overview tickets={tickets} />}
            {tab === "check" && <EscalationCheck tickets={tickets} selectedId={selected} onSelect={setSelected} />}
            {tab === "queue" && (
              <Queue
                tickets={tickets}
                onCheck={(id) => {
                  setSelected(id);
                  go("check");
                }}
              />
            )}
            {tab === "agents" && <Agents tickets={tickets} />}
            {tab === "scorecard" && <Scorecard tickets={tickets} onAiReady={() => setAiReady(aiAvailable())} />}
          </>
        )}
      </main>
    </div>
  );
}
