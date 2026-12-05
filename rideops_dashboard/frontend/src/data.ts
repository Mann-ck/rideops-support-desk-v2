import Papa from "papaparse";

/** One support ticket, with timestamps as epoch milliseconds (IST wall-clock read as UTC, so no timezone drift). */
export interface Ticket {
  id: string;
  createdAt: number;
  channel: string;
  clientId: string;
  clientName: string;
  tier: string;
  category: string;
  priority: string;
  description: string;
  agent: string;
  firstResponseAt: number | null;
  escalated: boolean;
  engTicketId: string;
  engHandoffs: number;
  engOutcome: string;
  status: string;
  firstClosedAt: number | null;
  finalClosedAt: number | null;
  reopenCount: number;
  csat: number | null;
}

const REQUIRED = [
  "ticket_id", "created_at", "category", "priority", "description", "assigned_agent",
  "escalated_to_eng", "eng_handoffs", "eng_outcome", "status", "final_closed_at", "reopen_count",
];

/** "2026-07-02 01:27" -> epoch ms. Treated as UTC on purpose so week maths never shifts with the viewer's timezone. */
export function parseStamp(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], m[6] ? +m[6] : 0);
}

function num(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export interface ParseResult {
  tickets: Ticket[];
  skipped: number;
  error?: string;
}

export function parseTickets(csv: string): ParseResult {
  if (!csv.trim()) return { tickets: [], skipped: 0, error: "No data loaded yet." };
  const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
  const cols = parsed.meta.fields ?? [];
  const missing = REQUIRED.filter((c) => !cols.includes(c));
  if (missing.length) {
    return { tickets: [], skipped: 0, error: `This file is missing columns: ${missing.join(", ")}` };
  }
  const tickets: Ticket[] = [];
  let skipped = 0;
  for (const r of parsed.data) {
    const createdAt = parseStamp(r.created_at);
    if (!r.ticket_id || createdAt === null) {
      skipped++;
      continue;
    }
    tickets.push({
      id: r.ticket_id,
      createdAt,
      channel: r.channel ?? "",
      clientId: r.client_id ?? "",
      clientName: r.client_name ?? "",
      tier: r.client_tier ?? "",
      category: r.category ?? "",
      priority: r.priority ?? "",
      description: r.description ?? "",
      agent: r.assigned_agent ?? "",
      firstResponseAt: parseStamp(r.first_response_at),
      escalated: (r.escalated_to_eng ?? "").trim().toLowerCase() === "yes",
      engTicketId: r.eng_ticket_id ?? "",
      engHandoffs: num(r.eng_handoffs) ?? 0,
      engOutcome: (r.eng_outcome ?? "").trim(),
      status: r.status ?? "",
      firstClosedAt: parseStamp(r.first_closed_at),
      finalClosedAt: parseStamp(r.final_closed_at),
      reopenCount: num(r.reopen_count) ?? 0,
      csat: num(r.csat_score),
    });
  }
  tickets.sort((a, b) => a.createdAt - b.createdAt);
  return { tickets, skipped };
}
