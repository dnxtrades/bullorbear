import { DurableObject } from "cloudflare:workers";
import { clean, findProblem } from "./filter.js";
import { judge } from "./language.js";
import { promptFor } from "./prompts.js";
import { networkOf } from "./network.js";
import { Prices } from "./prices.js";

const TOPICS = ["crypto", "stocks", "any"];
const STANCES = ["bull", "bear", "unsure"];
const REASONS = ["scam", "abuse", "sexual", "underage", "other"];

const DAY = 24 * 60 * 60 * 1000;
const REPORTS_TO_BLOCK = 3;       // different people, within a day
const REMATCH_PAUSE = 30 * 1000;  // don't pair the same two again right away
const BANS_TO_PAUSE_NETWORK = 5;  // banned browsers on one network, within a day
const MAX_PER_NETWORK = 10;       // open connections from one IP address
const BURST = 8;                  // messages at once, then one a second
const LOGIN_PAUSE = 15 * 60 * 1000;

export default {
  fetch: () => new Response("Not found", { status: 404 }),
};

/**
 * One object holds everyone who is connected. Message text only passes
 * through it: nothing anyone writes is saved.
 *
 * `people` keeps everyone in memory as { ws, me }. A copy of `me` is attached
 * to the socket, so it survives when Cloudflare puts the object to sleep.
 */
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.prices = new Prices(ctx.storage, env);
    this.people = new Map();  // id -> { ws, me, left, at }
    this.nets = new Map();    // network -> open connections
    this.waiting = new Map(); // "topic stance" -> people waiting, longest first
    this.badLogins = new Map();
    for (const topic of TOPICS) for (const stance of STANCES) this.waiting.set(`${topic} ${stance}`, new Map());

    const back = [];
    for (const ws of ctx.getWebSockets()) {
      const me = ws.deserializeAttachment();
      if (me) back.push(this.add(ws, me));
    }
    back.filter((p) => p.me.state === "waiting").sort((x, y) => x.me.since - y.me.since).forEach((p) => this.queue(p));

    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS reports (
          target TEXT, reporter TEXT, reason TEXT, at INTEGER,
          PRIMARY KEY (target, reporter))`
      );
      // Bans last until the owner lifts them. `id` is what the banned person quotes.
      // `net` holds who is banned: a browser's code, or a network's for browsers
      // without a cookie and for older bans. `home` is the network it happened on.
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS banned (net TEXT PRIMARY KEY, id TEXT UNIQUE, why TEXT, at INTEGER)");
      try { ctx.storage.sql.exec("ALTER TABLE banned ADD COLUMN home TEXT"); } catch {} // already there
      this.keepOldBans();
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS strikes (net TEXT PRIMARY KEY, at INTEGER)");
      await ctx.storage.delete("prices"); // from the earlier price source
      this.salt = await ctx.storage.get("salt");
      if (!this.salt) {
        this.salt = crypto.randomUUID();
        await ctx.storage.put("salt", this.salt);
      }
    });
  }

  add(ws, me) {
    const person = { ws, me, left: BURST, at: Date.now() };
    this.people.set(me.id, person);
    this.nets.set(me.net, (this.nets.get(me.net) || 0) + 1);
    return person;
  }
  queue(p) { this.waiting.get(`${p.me.topic} ${p.me.stance}`).set(p.me.id, p); }
  unqueue(p) { this.waiting.get(`${p.me.topic} ${p.me.stance}`)?.delete(p.me.id); }

  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/prices") return this.prices.get();

    const net = await this.hash(networkOf(request.headers.get("CF-Connecting-IP") || "local"));
    const device = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)device=([a-f0-9-]{36})(?:;|$)/)?.[1];
    const who = device ? await this.hash("device" + device) : net;
    if (pathname === "/api/admin") return this.admin(request, net, who);

    const { 0: client, 1: server } = new WebSocketPair();
    if (this.banId(who)) return this.refuse(client, server, who === net ? "network_banned" : "banned", this.banId(who));
    if (this.banId(net)) return this.refuse(client, server, "network_banned", this.banId(net));
    if (this.isBlocked(who)) return this.refuse(client, server, "blocked");
    if (this.isPaused(net)) return this.refuse(client, server, "network_paused");
    if ((this.nets.get(net) || 0) >= MAX_PER_NETWORK) return this.refuse(client, server, "too_many");

    this.ctx.acceptWebSocket(server);
    save(this.add(server, { id: crypto.randomUUID(), net, who, state: "idle", avoid: [] }));
    send(server, { t: "hello", online: this.people.size });
    return new Response(null, { status: 101, webSocket: client });
  }

  refuse(client, server, why, banId) {
    server.accept();
    send(server, { t: "refused", why, banId });
    server.close(1008, why);
    return new Response(null, { status: 101, webSocket: client });
  }

  person(ws) { return this.people.get(ws.deserializeAttachment()?.id); }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const p = this.person(ws);
    if (!p || !m) return;
    if (!allow(p, m.t === "msg" ? 1 : 0.5)) {
      if (m.t === "msg") send(ws, { t: "rejected", why: "fast", text: m.text });
      return;
    }

    if (m.t === "find") this.find(p, m);
    else if (m.t === "leave") this.leave(p);
    else if (m.t === "msg") this.message(p, m);
    else if (m.t === "typing" && p.me.state === "chat") send(this.people.get(p.me.peer)?.ws, { t: "typing", on: !!m.on });
    else if (m.t === "report") this.report(p, m);
  }

  webSocketClose(ws, code) { this.gone(this.person(ws)); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
  webSocketError(ws) { this.gone(this.person(ws)); }

  gone(p, why) {
    if (!p) return;
    this.people.delete(p.me.id);
    const open = this.nets.get(p.me.net) - 1;
    if (open > 0) this.nets.set(p.me.net, open); else this.nets.delete(p.me.net);
    this.stop(p, why);
  }

  find(p, m) {
    const { me } = p;
    const topic = TOPICS.includes(m.topic) ? m.topic : "any";
    const stance = STANCES.includes(m.stance) ? m.stance : "unsure";
    // Asking again with the same choice keeps your place in the queue.
    if (me.state !== "waiting" || me.topic !== topic || me.stance !== stance) {
      this.stop(p);
      Object.assign(me, { topic, stance, state: "waiting", since: Date.now() });
      this.queue(p);
    }

    const other = this.bestMatch(me);
    if (!other) {
      save(p);
      send(p.ws, { t: "waiting", online: this.people.size });
      return;
    }

    this.unqueue(p);
    this.unqueue(other);
    const them = other.me;
    const shared = me.topic === "any" ? them.topic : me.topic;
    const prompt = promptFor(shared);
    Object.assign(me, { state: "chat", peer: them.id, lastId: them.id, lastWho: them.who });
    Object.assign(them, { state: "chat", peer: me.id, lastId: me.id, lastWho: me.who });
    save(p);
    save(other);
    send(p.ws, { t: "matched", topic: shared, prompt, stance: them.stance });
    send(other.ws, { t: "matched", topic: shared, prompt, stance: me.stance });
  }

  /** Someone who disagrees first, then whoever has waited longest. */
  bestMatch(me) {
    const topics = me.topic === "any" ? TOPICS : [me.topic, "any"];
    const opposite = { bull: "bear", bear: "bull" }[me.stance];
    for (const stances of [[opposite], STANCES.filter((s) => s !== opposite)]) {
      let best = null;
      for (const topic of topics) for (const stance of stances) {
        for (const other of this.waiting.get(`${topic} ${stance}`)?.values() ?? []) {
          if (!compatible(me, other.me)) continue;
          if (!best || other.me.since < best.me.since) best = other;
          break;
        }
      }
      if (best) return best;
    }
    return null;
  }

  leave(p) { this.stop(p); save(p); }

  /** Takes someone out of the queue or their chat, and tells the other person. */
  stop(p, why) {
    const { me } = p;
    if (me.state === "waiting") this.unqueue(p);
    if (me.state === "chat") {
      const now = Date.now();
      const other = this.people.get(me.peer);
      if (other?.me.peer === me.id) {
        Object.assign(other.me, { state: "idle", peer: null, endedAt: now });
        save(other);
        send(other.ws, { t: "left", why });
      }
      me.endedAt = now;
    }
    Object.assign(me, { state: "idle", peer: null });
  }

  message(p, m) {
    const { ws, me } = p;
    if (me.state !== "chat") return;
    const text = clean(m.text ?? "");
    if (!text) return;
    const why = findProblem(text);
    if (why) return send(ws, { t: "rejected", why, text });

    const verdict = judge(text);
    if (verdict.action === "ban") return this.ban(p, verdict.why);
    if (verdict.action === "strike") {
      if (this.strike(me.who)) return this.ban(p, "nudes");
      return send(ws, { t: "rejected", why: "strike", text });
    }
    if (verdict.action === "block") return send(ws, { t: "rejected", why: "abuse", text });
    send(ws, { t: "sent", text: verdict.text });
    if (verdict.support) send(ws, { t: "support" });
    send(this.people.get(me.peer)?.ws, { t: "msg", text: verdict.text });
  }

  /** Ends the chat and keeps this browser out until the owner lifts it. The message isn't saved. */
  ban(p, why) {
    const { who, net } = p.me;
    this.saveBan(who, why, Date.now(), net);
    this.stop(p, "banned");
    this.disconnect(who, "banned", this.banId(who));
  }

  saveBan(who, why, at, home) {
    this.ctx.storage.sql.exec("INSERT OR IGNORE INTO banned (net, id, why, at, home) VALUES (?, ?, ?, ?, ?)", who, newBanId(), why, at, home);
  }

  /** Bans made before they had IDs. */
  keepOldBans() {
    const sql = this.ctx.storage.sql;
    if (!sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'bans'").toArray().length) return;
    for (const { net } of sql.exec("SELECT net FROM bans WHERE until > ?", Date.now()).toArray()) this.saveBan(net, "earlier", Date.now(), net);
    sql.exec("DROP TABLE bans");
  }

  /** Records a strike. True if there was already one within a day. */
  strike(who) {
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM strikes WHERE at < ?", now - DAY);
    const again = sql.exec("SELECT 1 FROM strikes WHERE net = ?", who).toArray().length > 0;
    sql.exec("INSERT OR REPLACE INTO strikes VALUES (?, ?)", who, now);
    return again;
  }

  banId(who) {
    return this.ctx.storage.sql.exec("SELECT id FROM banned WHERE net = ?", who).toArray()[0]?.id;
  }

  disconnect(who, why, banId) {
    for (const p of [...this.people.values()]) {
      if (p.me.who !== who) continue;
      send(p.ws, { t: "refused", why, banId });
      this.gone(p);
      p.ws.close(1008, why);
    }
  }

  report(p, m) {
    const { ws, me } = p;
    if (!me.lastWho) return;
    const target = me.lastWho;
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM reports WHERE at < ?", now - DAY);
    // Counted per network, so one person can't report as many browsers.
    if (target !== me.who) {
      sql.exec(
        "INSERT OR REPLACE INTO reports VALUES (?, ?, ?, ?)",
        target, me.net, REASONS.includes(m.reason) ? m.reason : "other", now
      );
    }
    this.stop(p);
    me.avoid = [...me.avoid, me.lastId].slice(-20);
    me.lastWho = me.lastId = null;
    save(p);
    send(ws, { t: "reported" });

    if (this.isBlocked(target)) this.disconnect(target, "blocked");
  }

  /** For the owner only. Off until ADMIN_PASSWORD is set, with 12 characters or more. */
  async admin(request, net, who) {
    const reply = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
    const password = this.env.ADMIN_PASSWORD || "";
    if (password.length < 12) return reply({ error: "off" }, 404);

    const now = Date.now();
    const tries = (this.badLogins.get(net) || []).filter((at) => now - at < LOGIN_PAUSE);
    if (tries.length >= 5) return reply({ error: "wait" }, 429);
    const given = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
    const [a, b] = await Promise.all([this.hash("admin" + decodeURIComponentSafe(given)), this.hash("admin" + password)]);
    if (a !== b) {
      this.badLogins.set(net, [...tries, now]);
      return reply({ error: "password" }, 401);
    }
    this.badLogins.delete(net);

    const sql = this.ctx.storage.sql;
    if (request.method === "POST") {
      const { unban } = await request.json().catch(() => ({}));
      if (typeof unban !== "string") return reply({ error: "request" }, 400);
      sql.exec("DELETE FROM banned WHERE net = ?", unban);
      sql.exec("DELETE FROM strikes WHERE net = ?", unban);
      sql.exec("DELETE FROM reports WHERE target = ?", unban);
    }
    // Accepts an ID however it was typed: "bb-7k4q2m", "BB 7K4Q2M" or just part of it.
    const typed = (new URL(request.url).searchParams.get("id") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^BB/, "").slice(0, 6);
    let waiting = 0, chatting = 0;
    for (const { me } of this.people.values()) { if (me.state === "waiting") waiting++; if (me.state === "chat") chatting++; }
    return reply({
      you: [who, net], online: this.people.size, waiting, chats: Math.floor(chatting / 2), needed: REPORTS_TO_BLOCK,
      total: sql.exec("SELECT COUNT(*) AS n FROM banned").one().n,
      bans: sql.exec("SELECT net, id, why, at, COALESCE(home, net) = net AS wide FROM banned WHERE id LIKE ? ORDER BY at DESC LIMIT 100", `BB-${typed}%`).toArray(),
      reports: sql.exec(
        `SELECT target AS net, COUNT(*) AS n, GROUP_CONCAT(DISTINCT reason) AS reasons, MAX(at) AS at
         FROM reports WHERE at > ? GROUP BY target ORDER BY n DESC, at DESC LIMIT 200`, now - DAY).toArray(),
    });
  }

  /** Stops someone who keeps coming back with a fresh browser. */
  isPaused(net) {
    const { n } = this.ctx.storage.sql
      .exec("SELECT COUNT(*) AS n FROM banned WHERE home = ? AND net != home AND at > ?", net, Date.now() - DAY)
      .one();
    return n >= BANS_TO_PAUSE_NETWORK;
  }

  isBlocked(who) {
    const { n } = this.ctx.storage.sql
      .exec("SELECT COUNT(*) AS n FROM reports WHERE target = ? AND at > ?", who, Date.now() - DAY)
      .one();
    return n >= REPORTS_TO_BLOCK;
  }

  async hash(ip) {
    const bytes = new TextEncoder().encode(this.salt + ip);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
}

function compatible(a, b) {
  if (a.id === b.id || a.avoid.includes(b.id) || b.avoid.includes(a.id)) return false;
  const justMet = a.lastId === b.id || b.lastId === a.id;
  return !(justMet && Date.now() - Math.max(a.endedAt || 0, b.endedAt || 0) < REMATCH_PAUSE);
}

/** Such as BB-7K4Q2M. No letters or digits that are easily mixed up, and no vowels, so no words. */
function newBanId() {
  const letters = "23456789CDFGHJKMNPQRTVWX";
  return "BB-" + [...crypto.getRandomValues(new Uint32Array(6))].map((n) => letters[n % letters.length]).join("");
}

/** A burst of messages, then about one a second. */
function allow(p, cost) {
  const now = Date.now();
  p.left = Math.min(BURST, p.left + (now - p.at) / 1000);
  p.at = now;
  if (p.left < cost) return false;
  p.left -= cost;
  return true;
}
function decodeURIComponentSafe(s) { try { return decodeURIComponent(s); } catch { return s; } }
function save(p) { try { p.ws.serializeAttachment(p.me); } catch {} }
function send(ws, data) { try { ws?.send(JSON.stringify(data)); } catch {} }
