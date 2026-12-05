/**
 * POST /api/ai  { task, input }  ->  { data, model } | { error }
 * Runs on the server only. GROQ_API_KEY never reaches the browser.
 */
import { TASKS, systemPrompt } from "./_tasks.js";

const MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]; // second is the fallback
const MAX_INPUT_CHARS = 14000;
const PER_MINUTE = 20;
const hits = new Map(); // best effort: per server instance, not a real quota

function limited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 500) hits.clear();
  return recent.length > PER_MINUTE;
}

function sameOrigin(req) {
  const origin = req.headers?.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function callGroq(key, model, task, input) {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      model,
      temperature: 0.2,
      // gpt-oss spends part of this budget on reasoning, so it must be generous.
      reasoning_effort: "low",
      max_completion_tokens: 2500,
      response_format: { type: "json_schema", json_schema: { name: task, strict: true, schema: TASKS[task].schema } },
      messages: [
        { role: "system", content: systemPrompt(task) },
        { role: "user", content: input },
      ],
    }),
  });
  if (!res.ok) {
    const err = new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 300)}`);
    err.status = res.status;
    throw err;
  }
  const json = await res.json();
  return JSON.parse(json.choices?.[0]?.message?.content ?? "");
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!sameOrigin(req)) return res.status(403).json({ error: "Cross-site requests are not allowed." });
  const ip = String(req.headers?.["x-forwarded-for"] ?? "local").split(",")[0];
  if (limited(ip)) return res.status(429).json({ error: "Too many AI requests. Wait a minute and try again." });

  const key = process.env.GROQ_API_KEY;
  if (!key) return res.status(503).json({ error: "AI is not set up: add GROQ_API_KEY on the server (see README)." });

  const { task, input } = req.body ?? {};
  if (typeof task !== "string" || !Object.hasOwn(TASKS, task) || !input || typeof input !== "object") {
    return res.status(400).json({ error: "Unknown AI task." });
  }
  const payload = JSON.stringify(input);
  if (payload.length > MAX_INPUT_CHARS) return res.status(413).json({ error: "Too much text. Shorten the notes and try again." });

  let last;
  for (const model of MODELS) {
    try {
      return res.status(200).json({ data: await callGroq(key, model, task, payload), model });
    } catch (e) {
      last = e;
      if (e?.status === 401 || e?.status === 403) break; // a bad key will not work on the other model either
    }
  }
  console.error("[ai]", task, last?.message);
  if (last?.status === 429) return res.status(429).json({ error: "Groq rate limit reached. Wait a minute and try again." });
  if (last?.status === 401 || last?.status === 403) return res.status(502).json({ error: "Groq rejected the API key. Check GROQ_API_KEY." });
  return res.status(502).json({ error: "The AI service did not return a usable answer. Try again." });
}
