/** Browser side of the AI features. All calls go to /api/ai; the key stays on the server. */
export interface Intake { category: string; matchedIssue: string; priority: string; priorityReason: string; summary: string; clientReply: string }
export interface Assist { extracted: { field: string; value: string; evidence: string }[]; questions: string[]; engineeringNote: string; clientUpdate: string }
export interface Duplicates { matches: { id: string; verdict: "same" | "related" | "different"; why: string }[]; advice: string }
export interface Briefing { headline: string; summary: string; watch: { metric: string; why: string }[]; actions: string[] }
export interface QueuePlan { items: { id: string; nextAction: string; clientUpdate: string }[] }

interface Outputs {
  intake: Intake;
  assist: Assist;
  duplicates: Duplicates;
  briefing: Briefing;
  queryPlan: import("./query").QueryPlan;
  explain: { answer: string };
  queuePlan: QueuePlan;
}

const cache = new Map<string, Promise<unknown>>(); // also merges identical requests already in flight

export function ai<K extends keyof Outputs>(task: K, input: object, fresh = false): Promise<Outputs[K]> {
  const body = JSON.stringify({ task, input });
  let pending = fresh ? undefined : cache.get(body);
  if (!pending) {
    pending = request(body);
    cache.set(body, pending);
    pending.catch(() => cache.delete(body));
  }
  return pending as Promise<Outputs[K]>;
}

async function request(body: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  } catch {
    throw new Error("Could not reach the AI service. Check your connection.");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data) throw new Error(json?.error ?? `AI service unavailable (HTTP ${res.status}). The rest of the dashboard still works.`);
  return json.data;
}
