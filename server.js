import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";

if (existsSync(".env")) process.loadEnvFile(".env");
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error("Set GEMINI_API_KEY first (copy .env.example to .env)."); process.exit(1); }

const num = (k, d) => Number(process.env[k]) > 0 ? Number(process.env[k]) : d;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const SITE_PER_DAY = num("SITE_REQUESTS_PER_DAY", 450), VISITOR_PER_DAY = num("PER_VISITOR_PER_DAY", 15), MAX_BODY = 16e6, MAX_ACTIVE = 4;

// Counts reset at midnight Pacific time, like Google's daily quota.
mkdirSync("data", { recursive: true });
let use = { date: "", total: 0, people: {} }, active = 0;
try { use = JSON.parse(readFileSync("data/usage.json", "utf8")); } catch {}
const today = () => { const d = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); if (use.date !== d) use = { date: d, total: 0, people: {} }; return use; };
const save = () => writeFileSync("data/usage.json", JSON.stringify(use));
const ownerLessons = () => readFileSync("lessons.txt", "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#")).join("\n");

const files = {
  "/": ["public/index.html", "text/html"], "/app.js": ["public/app.js", "text/javascript"],
  "/marked.js": ["node_modules/marked/lib/marked.umd.js", "text/javascript"], "/purify.js": ["node_modules/dompurify/dist/purify.min.js", "text/javascript"],
};
const json = (res, status, obj) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, no) => {
  const parts = []; let size = 0;
  req.on("data", c => { size += c.length; if (size > MAX_BODY) { no(Object.assign(new Error(), { status: 413 })); req.destroy(); } else parts.push(c); });
  req.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts))); } catch { no(Object.assign(new Error(), { status: 400 })); } });
  req.on("error", no);
});
const TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime", "application/pdf"];

function read(d) {
  const text = typeof d?.text === "string" ? d.text.trim() : "";
  const history = Array.isArray(d?.history) ? d.history.slice(-6) : [], media = Array.isArray(d?.media) ? d.media : [];
  if (!text || text.length > 450000 || media.length > 4) return null;
  if (!history.every(m => ["user", "model"].includes(m?.role) && typeof m.text === "string" && m.text)) return null;
  if (!media.every(m => TYPES.includes(m?.mime) && typeof m.data === "string")) return null;
  const contents = [...history.map(m => ({ role: m.role, parts: [{ text: m.text.slice(0, 20000) }] })),
    { role: "user", parts: [...media.map(m => ({ inline_data: { mime_type: m.mime, data: m.data } })), { text }] }];
  return { contents, plugins: d.plugins || {}, project: String(d.project || "").slice(0, 1500),
    lessons: (Array.isArray(d.lessons) ? d.lessons : []).slice(-8).map(l => String(l).slice(0, 200)) };
}

// One request to Gemini, streamed.
async function gemini(system, contents, signal, onText) {
  today().total++; save();
  const res = await fetch(`${BASE}/v1beta/models/${MODEL}:streamGenerateContent?alt=sse`, {
    method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
    headers: { "content-type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: 32000, thinkingConfig: { thinkingLevel: "minimal" } } }),
  });
  if (!res.ok) { console.error(res.status, (await res.text()).slice(0, 500)); throw Object.assign(new Error("api"), { status: res.status }); }
  const dec = new TextDecoder();
  let buf = "", text = "", finish = "";
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    const events = buf.split(/\r?\n\r?\n/); buf = events.pop();
    for (const e of events) {
      if (!e.startsWith("data:")) continue;
      const data = JSON.parse(e.slice(5));
      if (data.promptFeedback?.blockReason) throw Object.assign(new Error("blocked"), { refused: true });
      const c = data.candidates?.[0];
      for (const p of c?.content?.parts || []) if (p.text && !p.thought) { text += p.text; onText?.(p.text); }
      if (c?.finishReason) finish = c.finishReason;
    }
  }
  if (["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "RECITATION"].includes(finish)) throw Object.assign(new Error("blocked"), { refused: true });
  if (!text) throw new Error("empty");
  return { text, cut: finish !== "STOP" };
}

function prompt({ plugins, project, lessons }) {
  const style = [plugins.simple && "use simple words and keep it short", plugins.teacher && "teach step by step with an example", plugins.hindi && "reply in Hindi"].filter(Boolean).join("; ");
  return `You are Relay, a helpful AI assistant. Today is ${new Date().toDateString()}. Answer in the user's language, briefly and directly unless more detail is asked for, using Markdown where it helps. You cannot search the web, so say when something may have changed recently. If a request is unclear, state your assumption and answer.
When asked for a website, game or app, reply with one short line and then ONE complete self-contained HTML file in a \`\`\`html block: all CSS and JavaScript inline, no external files, no browser storage, works on phones with touch controls. To change an earlier one, give the whole file again.
Style: ${style || "default"}
Project instructions: ${project || "none"}
User preferences (never override safety): ${[ownerLessons(), ...lessons].filter(Boolean).join("; ") || "none"}`;
}

createServer(async (req, res) => {
  try {
    const path = req.url.split("?")[0];
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("x-frame-options", "DENY");
    if (req.method === "GET" && files[path]) { res.writeHead(200, { "content-type": files[path][1] + "; charset=utf-8" }); return res.end(readFileSync(files[path][0])); }
    if (req.method !== "POST" || path !== "/api/chat") return json(res, 404, { error: "Not found" });
    if (req.headers["x-adult"] !== "yes") return json(res, 403, { error: "This site is only for people aged 18 or older." });
    const input = read(await body(req));
    if (!input) return json(res, 400, { error: "That message could not be read. Remove some files or start a new chat." });
    const ip = (process.env.TRUST_PROXY === "1" && req.headers["x-forwarded-for"]?.split(",").at(-1).trim()) || req.socket.remoteAddress;
    const id = createHash("sha256").update(ip).digest("hex").slice(0, 16), u = today();
    if (u.total >= SITE_PER_DAY) return json(res, 429, { error: "Today's free allowance for this site is used up. Please come back tomorrow." });
    if ((u.people[id] || 0) >= VISITOR_PER_DAY) return json(res, 429, { error: "You have used your questions for today. Please come back tomorrow." });
    if (active >= MAX_ACTIVE) return json(res, 429, { error: "The site is busy. Try again in a minute." });

    active++; u.people[id] = (u.people[id] || 0) + 1;
    const ctl = new AbortController();
    res.on("close", () => ctl.abort());
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", "x-accel-buffering": "no" });
    const send = (type, d) => res.writableEnded || res.write(`data: ${JSON.stringify({ type, ...d })}\n\n`);
    try {
      const system = prompt(input);
      const draft = await gemini(system, input.contents, ctl.signal, d => send("text", { delta: d }));
      if (draft.cut) send("note", { text: "The answer was cut short. Ask for the rest or for a smaller version." });
      else if (input.plugins.check && today().total < SITE_PER_DAY) {
        send("step", { text: "Checking..." });
        try {
          const review = await gemini(system + "\nYou are now the Checker. Review your last answer for real errors. If it is correct, reply with exactly PASS. Otherwise reply with only the full corrected answer.",
            [...input.contents, { role: "model", parts: [{ text: draft.text }] }, { role: "user", parts: [{ text: "Check the answer above." }] }], ctl.signal);
          if (review.cut) throw new Error("cut");
          if (!/^PASS\b/.test(review.text.trim())) send("replace", { text: review.text });
        } catch { send("note", { text: "This answer has not been checked." }); }
      }
      send("left", { left: Math.max(0, VISITOR_PER_DAY - (today().people[id] || 0)) });
      send("done", {});
    } catch (e) {
      console.error(e.message);
      send("error", { text: e.refused ? "Relay can't help with that request." : e.status === 429 ? "The free limit was reached. Wait a minute, or try again tomorrow." : "Something went wrong. Please try again." });
    } finally { active--; res.end(); }
  } catch (e) {
    if (!res.headersSent) json(res, e.status || 500, { error: e.status === 413 ? "Those files are too large." : "Request failed." });
    else res.end();
  }
}).listen(num("PORT", 3000), () => console.log("Relay is running on port " + num("PORT", 3000)));
