import type { Ticket } from "./data";
import { DAY } from "./metrics";

const STOP = new Set("the a an is are of for to on in not and or with at by from after has have was still".split(" "));
const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => w.length > 1 && !STOP.has(w)) ?? []);

export function similarity(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  let both = 0;
  x.forEach((w) => y.has(w) && both++);
  return both ? both / (x.size + y.size - both) : 0;
}

export interface Candidate { id: string; engTicketId: string; description: string; client: string; sameClient: boolean; daysBefore: number; outcome: string; score: number }

/**
 * Escalations from the 14 days before `before` that are worth comparing: same category, or similar wording.
 * Engineering verdicts that did not exist yet at `before` are hidden.
 */
export function duplicateCandidates(
  tickets: Ticket[],
  subject: { id?: string; category: string; text: string; clientName?: string },
  before: number,
  limit = 8,
): Candidate[] {
  return tickets
    .filter((t) => t.escalated && t.id !== subject.id && t.createdAt < before && t.createdAt >= before - 14 * DAY)
    .map((t) => {
      const sim = similarity(subject.text, t.description);
      const sameClient = !!subject.clientName && t.clientName === subject.clientName;
      const decided = t.finalClosedAt !== null && t.finalClosedAt < before;
      return {
        id: t.id,
        engTicketId: t.engTicketId,
        description: t.description,
        client: t.clientName,
        sameClient,
        daysBefore: Math.round(((before - t.createdAt) / DAY) * 10) / 10,
        outcome: decided ? t.engOutcome : "Still open with engineering",
        eligible: sim >= 0.2 || t.category === subject.category,
        score: sim + (t.category === subject.category ? 0.25 : 0) + (sameClient ? 0.15 : 0),
      };
    })
    .filter((c) => c.eligible)
    .sort((a, b) => b.score - a.score || a.daysBefore - b.daysBefore)
    .slice(0, limit)
    .map(({ eligible: _eligible, ...c }) => c);
}
