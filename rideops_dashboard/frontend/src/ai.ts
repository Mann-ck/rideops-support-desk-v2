/**
 * Groq Chat Completions API wrapper.
 *
 * Key source priority:
 *   1. VITE_GROQ_API_KEY build-time env var (works locally with .env.local)
 *   2. localStorage key "groq_api_key" (set by the UI key input — works on any deployment)
 *
 * This means the app works both locally (env var) and on Vercel (localStorage),
 * without needing to bake the key into the build.
 */

const BUILD_KEY = import.meta.env.VITE_GROQ_API_KEY as string | undefined;
const LS_KEY = "groq_api_key";
const MODEL = "openai/gpt-oss-120b";

export function getKey(): string {
  if (BUILD_KEY && BUILD_KEY.trim().length > 10) return BUILD_KEY.trim();
  try {
    return (localStorage.getItem(LS_KEY) ?? "").trim();
  } catch {
    return "";
  }
}

export function saveKey(key: string) {
  try {
    localStorage.setItem(LS_KEY, key.trim());
  } catch {}
}

export function aiAvailable(): boolean {
  return getKey().length > 10;
}

async function chat(system: string, user: string, maxTokens = 600): Promise<string> {
  const key = getKey();
  if (!key) throw new Error("No Groq API key configured.");
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: maxTokens,
      temperature: 0.3,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Groq error ${res.status}: ${err}`);
  }
  const json = await res.json();
  return (json.choices?.[0]?.message?.content ?? "").trim();
}

// ---------------------------------------------------------------------------
// Feature 1: draft an escalation note for the L1 agent
// ---------------------------------------------------------------------------
export interface NoteContext {
  ticketId: string;
  clientName: string;
  tier: string;
  priority: string;
  raisedAt: string;
  category: string;
  description: string;
  checks: { label: string; done: boolean }[];
  details: { label: string; value: string }[];
  recentEscalations: { id: string; outcome: string }[];
  timesSeenBefore: number;
  timesSolvedAtL1: number;
}

export async function draftEscalationNote(ctx: NoteContext): Promise<string> {
  const system = `You are a support operations assistant for RideOps, a corporate employee-transport platform.
Your job is to write a clear, concise escalation note that an L1 support agent will send to the engineering team.
Write in plain English. Be specific. Never invent details not in the context.
Structure: one short paragraph describing the issue and its business impact, then a bullet list of what L1 already checked, then a bullet list of technical details engineering needs.
Do not add greetings or sign-offs.`;

  const checkLines = ctx.checks.map((c) => `  [${c.done ? "x" : " "}] ${c.label}`).join("\n");
  const detailLines = ctx.details.map((d) => `  - ${d.label}: ${d.value || "not provided"}`).join("\n");
  const historyNote =
    ctx.recentEscalations.length > 0
      ? `Related escalations in the last 14 days: ${ctx.recentEscalations.map((r) => `${r.id} (${r.outcome})`).join(", ")}.`
      : `This issue has been seen ${ctx.timesSeenBefore} times before; ${ctx.timesSolvedAtL1} were solved at L1 without escalating.`;

  const user = `Ticket: ${ctx.ticketId}
Client: ${ctx.clientName} (${ctx.tier}), Priority: ${ctx.priority}, Raised: ${ctx.raisedAt}
Category: ${ctx.category}
Issue: ${ctx.description}

L1 pre-escalation checks:
${checkLines}

Details collected for engineering:
${detailLines}

History: ${historyNote}

Write the escalation note now.`;

  return chat(system, user, 600);
}

// ---------------------------------------------------------------------------
// Feature 2: plain-English weekly digest for the head of operations
// ---------------------------------------------------------------------------
export interface WeekDigestContext {
  weekLabel: string;
  openAtEnd: number | null;
  openTarget: number;
  avoidableShare: number | null;
  avoidableTarget: number;
  pingPongShare: number | null;
  pingPongTarget: number;
  medianCloseEsc: number | null;
  medianCloseTarget: number;
  reopenRate: number | null;
  reopenTarget: number;
  csat: number | null;
  csatTarget: number;
  created: number;
  escalated: number;
  prevOpenAtEnd: number | null;
}

export async function draftWeeklyDigest(ctx: WeekDigestContext): Promise<string> {
  const system = `You are a support operations analyst for RideOps, a corporate employee-transport platform.
Write a weekly performance digest for Ritika, the Head of Operations. She is busy.
Rules:
- Maximum 4 sentences total.
- Lead with the open-ticket number and whether it moved in the right direction vs last week.
- Name the one or two metrics furthest from target and say what they mean in plain English.
- End with one concrete thing the support lead should focus on this week.
- Do not use jargon. Do not use bullet points. Write in flowing sentences.`;

  const p = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(0)}%`);
  const h = (x: number | null) => (x === null ? "n/a" : x >= 48 ? `${(x / 24).toFixed(1)} days` : `${x.toFixed(0)} hours`);
  const delta = ctx.prevOpenAtEnd !== null && ctx.openAtEnd !== null ? ` (was ${ctx.prevOpenAtEnd} last week)` : "";

  const user = `Week: ${ctx.weekLabel}
Tickets raised: ${ctx.created}, escalated: ${ctx.escalated}

Metrics vs targets:
- Open tickets at week end: ${ctx.openAtEnd ?? "n/a"}${delta} — target ≤ ${ctx.openTarget}
- Avoidable escalations (bounced back): ${p(ctx.avoidableShare)} — target ≤ ${p(ctx.avoidableTarget)}
- Escalations bounced 2+ times: ${p(ctx.pingPongShare)} — target ≤ ${p(ctx.pingPongTarget)}
- Median time to close escalated ticket: ${h(ctx.medianCloseEsc)} — target ≤ ${h(ctx.medianCloseTarget)}
- Reopen rate: ${p(ctx.reopenRate)} — target ≤ ${p(ctx.reopenTarget)}
- CSAT: ${ctx.csat?.toFixed(2) ?? "n/a"} — target ≥ ${ctx.csatTarget}

Write the digest now.`;

  return chat(system, user, 300);
}
