// Everything that does not need the editor: links, the search stream, and the entry for an assistant's settings file.
"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");

const SITE = "https://firstclient.tensorust.com";
const CH = "openvsx"; // the only thing we count: that a visit came from this extension
const MCP = `${SITE}/mcp?ch=${CH}`;
const NAME = "first-client";

// id: [label, awning colour]. The ids are the ones the search knows.
const TRADES = {
  any: ["Any local business", "#d8230f"],
  restaurants: ["Restaurants and cafes", "#b3261e"], bakeries: ["Bakeries and desserts", "#c2477a"], bars: ["Bars and nightlife", "#5b2a5f"], food_trucks: ["Food trucks and caterers", "#c4570f"],
  barbers: ["Barbershops", "#22408a"], salons: ["Hair and beauty salons", "#8c3b76"], nails: ["Nail salons", "#c03a63"], spas: ["Spas and massage", "#3f7a6c"], tattoo: ["Tattoo and piercing", "#3a332c"],
  gyms: ["Gyms and trainers", "#1f4f8f"], dentists: ["Dentists", "#1c7a8c"], clinics: ["Clinics and therapists", "#2d6f8f"], vets: ["Vets", "#2f7a4b"], pets: ["Pet groomers and pet care", "#a8601b"],
  auto_repair: ["Auto repair", "#2f4a63"], auto_detail: ["Car wash and detailing", "#1d6fa5"], plumbers: ["Plumbers", "#1b5fa8"], electricians: ["Electricians", "#94650a"], hvac: ["Heating and cooling", "#b1481c"],
  roofers: ["Roofers", "#7a3f2a"], contractors: ["Contractors and remodelers", "#9a5a14"], landscapers: ["Landscaping and tree service", "#3c7030"], cleaners: ["Cleaning services", "#22788a"], painters: ["Painters", "#6b4aa0"],
  movers: ["Movers and storage", "#8a5a2b"], locksmiths: ["Locksmiths", "#58531f"], florists: ["Florists", "#a83a6d"], photographers: ["Photographers and studios", "#46424f"], events: ["Event and party services", "#a3357f"],
  daycares: ["Daycares and childcare", "#c14d1a"], tutors: ["Tutors and lessons", "#2c5a7d"], lawyers: ["Law offices", "#26413a"], accountants: ["Accountants and tax", "#2e6350"], realtors: ["Real estate agents", "#97332f"],
  insurance: ["Insurance agents", "#2a4a86"], shops: ["Local shops", "#256d5a"],
};

const query = (o) => new URLSearchParams(o).toString().replace(/\+/g, "%20");
const searchUrl = (loc, trade) => `${SITE}/api/search?${query({ loc, industry: trade, problem: "any", limit: "10", ch: CH })}`;
/** The same search on the site. pick names the business the person pressed. */
const siteUrl = (loc, trade, pick) => `${SITE}/?${query({ loc, industry: trade, go: "1", ch: CH, ...(pick ? { pick } : {}) })}`;

const REACH = { phone: "phone", email: "email", facebook: "Facebook", instagram: "Instagram", form: "contact form" };
const either = (a) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} or ${a[a.length - 1]}`);
const usd = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Only what the side view shows. */
function slim(c) {
  const first = c.primary?.title, rest = (c.findings ?? []).map((f) => f.title).filter((t) => t !== first);
  return {
    id: String(c.id), title: String(c.teaser), colour: (TRADES[c.industry] ?? TRADES.any)[1],
    problems: [first, ...rest].filter(Boolean).slice(0, 4),
    price: `${usd(c.price.low)} to ${usd(c.price.high)}`, scope: String(c.price.scope ?? ""),
    reach: either((c.reach ?? []).map((r) => REACH[r] ?? r)), left: Math.max(0, Math.min(3, Number(c.seats_left) || 0)), score: Math.round(c.score?.total ?? 0),
  };
}

/** Reads the answer line by line, as it arrives. */
async function* events(body) {
  const dec = new TextDecoder(); let buf = "";
  const parse = (l) => { try { return JSON.parse(l); } catch { return null; } };
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    const parts = buf.split("\n"); buf = parts.pop();
    for (const p of parts) { const e = p.trim() && parse(p); if (e) yield e; }
  }
  const e = buf.trim() && parse(buf); if (e) yield e;
}

/** Which settings file an editor reads for its assistant, and which word it uses for the address. null: we do not know it, so we never write. */
function settingsFile(app, home) {
  const a = app.toLowerCase();
  if (a.includes("windsurf")) return { file: path.join(home, ".codeium", a.includes("next") ? "windsurf-next" : "windsurf", "mcp_config.json"), key: "serverUrl" };
  if (a.includes("antigravity")) return { file: path.join(home, ".gemini", "config", "mcp_config.json"), key: "serverUrl" };
  if (a.includes("kiro")) return { file: path.join(home, ".kiro", "settings", "mcp.json"), key: "url" };
  return null;
}
const snippet = (key = "url") => JSON.stringify({ mcpServers: { [NAME]: { [key]: MCP } } }, null, 2);
/** Spaces at the end make the length a multiple of three, so the code has no = in it that a link could change. */
const cursorLink = () => { const s = JSON.stringify({ url: MCP }); return `cursor://anysphere.cursor-deeplink/mcp/install?name=${NAME}&config=${Buffer.from(s.padEnd(Math.ceil(s.length / 3) * 3)).toString("base64url")}`; };

/** Adds our entry and nothing else. Returns "added", "there" or "unreadable" (then the file stays as it is). */
async function addServer(file, key) {
  let text = null;
  try { text = await fs.readFile(file, "utf8"); } catch (e) { if (e.code !== "ENOENT") return "unreadable"; }
  let all = {};
  if (text?.replace(/^\uFEFF/, "").trim()) {
    try { all = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { return "unreadable"; }
    if (!all || typeof all !== "object" || Array.isArray(all) || (all.mcpServers !== undefined && (typeof all.mcpServers !== "object" || !all.mcpServers || Array.isArray(all.mcpServers)))) return "unreadable";
  }
  if (all.mcpServers?.[NAME]) return "there";
  all.mcpServers = { ...all.mcpServers, [NAME]: { [key]: MCP } };
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(all, null, 2) + "\n");
  await fs.rename(tmp, file);
  return "added";
}

module.exports = { SITE, CH, MCP, NAME, TRADES, searchUrl, siteUrl, slim, events, settingsFile, snippet, cursorLink, addServer };
