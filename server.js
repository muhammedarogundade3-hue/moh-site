// Moh Educational Consult - tracking backend (no dependencies, Node 16+)
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "";           // REQUIRED: your secret dashboard password
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const LOG = path.join(DATA_DIR, "events.jsonl");
const STREAMS = ["Science", "Arts", "Commercial"];

if (!ADMIN_KEY) console.warn("WARNING: ADMIN_KEY is not set. The admin dashboard is disabled until you set it.");
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- helpers ----------
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const safeEq = (a, b) => {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const isAdmin = (req) => ADMIN_KEY && safeEq(req.headers["x-admin-key"] || "", ADMIN_KEY);

function readEvents() {
  if (!fs.existsSync(LOG)) return [];
  return fs.readFileSync(LOG, "utf8").split("\n").filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
}
function appendEvent(e) { fs.appendFileSync(LOG, JSON.stringify(e) + "\n"); }

// simple per-IP rate limit: 30 tracking calls / minute
const hits = new Map();
function limited(ip) {
  const now = Date.now(), w = (hits.get(ip) || []).filter((t) => now - t < 60000);
  w.push(now); hits.set(ip, w);
  return w.length > 30;
}
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();

function buildStats() {
  const ev = readEvents();
  const attempts = new Map();                 // sid -> attempt
  for (const e of ev) {
    if (e.type === "start") attempts.set(e.sid, { ...e, finished: false });
    else if (e.type === "finish" && attempts.has(e.sid)) {
      const a = attempts.get(e.sid);
      Object.assign(a, { finished: true, score: e.score, total: e.total, finishedAt: e.ts });
    }
  }
  const list = [...attempts.values()];
  const dayKey = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  const today = dayKey(Date.now());
  const devices = new Set(list.map((a) => a.did));
  const finished = list.filter((a) => a.finished);
  const byStream = {}, perDay = {};
  for (const a of list) {
    byStream[a.stream] = (byStream[a.stream] || 0) + 1;
    const d = dayKey(a.ts); perDay[d] = (perDay[d] || 0) + 1;
  }
  const avg = finished.length ? Math.round(finished.reduce((s, a) => s + a.score / a.total * 100, 0) / finished.length) : 0;
  return {
    totalLogins: list.length,                       // every test started
    uniqueCandidates: devices.size,                 // distinct devices/browsers
    todayLogins: list.filter((a) => dayKey(a.ts) === today).length,
    completed: finished.length,
    averageScorePercent: avg,
    byStream,
    perDay,
    recent: list.slice().reverse().slice(0, 500).map((a) => ({
      time: a.ts, name: a.name, stream: a.stream, elective: a.elective,
      status: a.finished ? "Finished" : "Started",
      score: a.finished ? `${a.score}/${a.total}` : ""
    }))
  };
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let b = ""; req.on("data", (c) => { b += c; if (b.length > 5000) { reject(new Error("too big")); req.destroy(); } });
    req.on("end", () => { try { resolve(JSON.parse(b || "{}")); } catch (e) { reject(e); } });
  });
}

// ---------- server ----------
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  try {
    // record a candidate event
    if (req.method === "POST" && url.pathname === "/api/track") {
      if (limited(ip)) return send(res, 429, { ok: false });
      const b = await readBody(req);
      const type = b.type === "finish" ? "finish" : b.type === "start" ? "start" : null;
      const sid = clean(b.sid, 40), did = clean(b.did, 60);
      if (!type || !sid) return send(res, 400, { ok: false });
      if (type === "start") {
        const name = clean(b.name, 80), stream = STREAMS.includes(b.stream) ? b.stream : null;
        if (!name || !stream) return send(res, 400, { ok: false });
        appendEvent({ type, ts: Date.now(), sid, did, name, stream, elective: clean(b.elective, 60) });
      } else {
        const score = Math.max(0, Math.min(100, parseInt(b.score, 10) || 0));
        const total = Math.max(1, Math.min(100, parseInt(b.total, 10) || 100));
        appendEvent({ type, ts: Date.now(), sid, score, total });
      }
      return send(res, 200, { ok: true });
    }

    // admin: stats
    if (req.method === "GET" && url.pathname === "/api/stats") {
      if (!isAdmin(req)) return send(res, 401, { error: "Wrong or missing admin key" });
      return send(res, 200, buildStats());
    }
    // admin: CSV export
    if (req.method === "GET" && url.pathname === "/api/export.csv") {
      if (!isAdmin(req)) return send(res, 401, "Unauthorized", "text/plain");
      const q = (v) => '"' + String(v).replace(/"/g, '""').replace(/^[=+\-@]/, "'$&") + '"';
      const rows = [["Time (Lagos)", "Name", "Stream", "Elective", "Status", "Score"]];
      for (const r of buildStats().recent)
        rows.push([new Date(r.time).toLocaleString("en-GB", { timeZone: "Africa/Lagos" }), r.name, r.stream, r.elective, r.status, r.score]);
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=candidates.csv" });
      return res.end(rows.map((r) => r.map(q).join(",")).join("\n"));
    }

    // pages
    if (req.method === "GET" && url.pathname === "/admin")
      return send(res, 200, fs.readFileSync(path.join(__dirname, "admin.html"), "utf8"), "text/html");
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html"))
      return send(res, 200, fs.readFileSync(path.join(__dirname, "index.html"), "utf8"), "text/html");

    send(res, 404, { error: "Not found" });
  } catch (e) {
    send(res, 400, { ok: false });
  }
}).listen(PORT, () => console.log("Running on port " + PORT));
