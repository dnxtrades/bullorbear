import { DurableObject } from "cloudflare:workers";
import { clean, findProblem } from "./filter.js";
import { judge } from "./language.js";
import { promptFor } from "./prompts.js";
import { Prices } from "./prices.js";

const TOPICS = ["crypto", "stocks", "any"];
const STANCES = ["bull", "bear", "unsure"];
const REASONS = ["scam", "abuse", "sexual", "underage", "other"];

const DAY = 24 * 60 * 60 * 1000;
const REPORTS_TO_BLOCK = 3;       // different people, within a day
const BAN = 7 * DAY;              // for threats and slurs
const REMATCH_PAUSE = 30 * 1000;  // don't pair the same two again right away
const MAX_PER_NETWORK = 10;       // open connections from one IP address

export default {
  fetch: () => new Response("Not found", { status: 404 }),
};

/**
 * One object holds everyone who is connected. Message text only passes
 * through it: nothing anyone writes is saved.
 */
export class Lobby extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.prices = new Prices(ctx.storage, env);
    this.people = new Map(); // id -> socket
    this.buckets = new Map(); // id -> rate limit
    for (const ws of ctx.getWebSockets()) {
      const me = ws.deserializeAttachment();
      if (me) this.people.set(me.id, ws);
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(
        `CREATE TABLE IF NOT EXISTS reports (
          target TEXT, reporter TEXT, reason TEXT, at INTEGER,
          PRIMARY KEY (target, reporter))`
      );
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS bans (net TEXT PRIMARY KEY, until INTEGER)");
      ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS strikes (net TEXT PRIMARY KEY, at INTEGER)");
      this.salt = await ctx.storage.get("salt");
      if (!this.salt) {
        this.salt = crypto.randomUUID();
        await ctx.storage.put("salt", this.salt);
      }
    });
  }

  async fetch(request) {
    if (new URL(request.url).pathname === "/prices") return this.prices.get();

    const net = await this.hash(request.headers.get("CF-Connecting-IP") || "local");
    const { 0: client, 1: server } = new WebSocketPair();

    const until = this.bannedUntil(net);
    if (until) return this.refuse(client, server, "network_banned", until);
    if (this.isBlocked(net)) return this.refuse(client, server, "blocked");
    let same = 0;
    for (const ws of this.people.values()) if (ws.deserializeAttachment()?.net === net) same++;
    if (same >= MAX_PER_NETWORK) return this.refuse(client, server, "too_many");

    const me = { id: crypto.randomUUID(), net, state: "idle", avoid: [] };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(me);
    this.people.set(me.id, server);
    send(server, { t: "hello", online: this.people.size });
    return new Response(null, { status: 101, webSocket: client });
  }

  refuse(client, server, why, until) {
    server.accept();
    send(server, { t: "refused", why, until });
    server.close(1008, why);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 4000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const me = ws.deserializeAttachment();
    if (!me || !m) return;
    if (!this.allow(me.id, m.t === "msg" ? 1 : 0.5)) {
      if (m.t === "msg") send(ws, { t: "rejected", why: "fast", text: m.text });
      return;
    }

    if (m.t === "find") this.find(ws, me, m);
    else if (m.t === "leave") this.leave(ws, me);
    else if (m.t === "msg") this.message(ws, me, m);
    else if (m.t === "typing" && me.state === "chat") send(this.people.get(me.peer), { t: "typing", on: !!m.on });
    else if (m.t === "report") this.report(ws, me, m);
  }

  webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
  webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    const me = ws.deserializeAttachment();
    if (!me || !this.people.has(me.id)) return;
    this.people.delete(me.id);
    this.buckets.delete(me.id);
    this.endChat(me);
  }

  find(ws, me, m) {
    if (me.state === "chat") me = this.endChat(me);
    me.topic = TOPICS.includes(m.topic) ? m.topic : "any";
    me.stance = STANCES.includes(m.stance) ? m.stance : "unsure";
    if (me.state !== "waiting") me.since = Date.now();
    me.state = "waiting";

    // Best available person: someone who disagrees first, then whoever has waited longest.
    let best = null;
    for (const other of this.people.values()) {
      const them = other.deserializeAttachment();
      if (!them || them.id === me.id || them.state !== "waiting" || !compatible(me, them)) continue;
      const score = opposite(me.stance, them.stance) ? 1 : 0;
      if (!best || score > best.score || (score === best.score && them.since < best.them.since)) {
        best = { ws: other, them, score };
      }
    }
    if (!best) {
      save(ws, me);
      send(ws, { t: "waiting", online: this.people.size });
      return;
    }

    const { ws: other, them } = best;
    const topic = me.topic === "any" ? them.topic : me.topic;
    const prompt = promptFor(topic);
    Object.assign(me, { state: "chat", peer: them.id, lastId: them.id, lastNet: them.net });
    Object.assign(them, { state: "chat", peer: me.id, lastId: me.id, lastNet: me.net });
    save(ws, me);
    save(other, them);
    send(ws, { t: "matched", topic, prompt, stance: them.stance });
    send(other, { t: "matched", topic, prompt, stance: me.stance });
  }

  leave(ws, me) {
    if (me.state === "chat") me = this.endChat(me);
    me.state = "idle";
    save(ws, me);
  }

  /** Ends the conversation for the other person and returns my updated record. */
  endChat(me, why) {
    const now = Date.now();
    const other = me.state === "chat" && this.people.get(me.peer);
    if (other) {
      const them = other.deserializeAttachment();
      if (them.peer === me.id) {
        Object.assign(them, { state: "idle", peer: null, endedAt: now });
        save(other, them);
        send(other, { t: "left", why });
      }
    }
    return Object.assign(me, { state: "idle", peer: null, endedAt: now });
  }

  message(ws, me, m) {
    if (me.state !== "chat") return;
    const text = clean(m.text ?? "");
    if (!text) return;
    const why = findProblem(text);
    if (why) return send(ws, { t: "rejected", why, text });

    const verdict = judge(text);
    if (verdict.action === "ban") return this.ban(me);
    if (verdict.action === "strike") {
      if (this.strike(me.net)) return this.ban(me);
      return send(ws, { t: "rejected", why: "strike", text });
    }
    if (verdict.action === "block") return send(ws, { t: "rejected", why: "abuse", text });
    send(ws, { t: "sent", text: verdict.text });
    if (verdict.support) send(ws, { t: "support" });
    send(this.people.get(me.peer), { t: "msg", text: verdict.text });
  }

  /** Ends the chat and keeps this network out for a week. The message isn't saved. */
  ban(me) {
    const now = Date.now();
    const until = now + BAN;
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM bans WHERE until < ?", now);
    sql.exec("INSERT OR REPLACE INTO bans VALUES (?, ?)", me.net, until);
    this.endChat(me, "banned");
    this.disconnect(me.net, "banned", until);
  }

  /** Records a strike. True if there was already one within a day. */
  strike(net) {
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM strikes WHERE at < ?", now - DAY);
    const again = sql.exec("SELECT 1 FROM strikes WHERE net = ?", net).toArray().length > 0;
    sql.exec("INSERT OR REPLACE INTO strikes VALUES (?, ?)", net, now);
    return again;
  }

  bannedUntil(net) {
    const [row] = this.ctx.storage.sql.exec("SELECT until FROM bans WHERE net = ? AND until > ?", net, Date.now()).toArray();
    return row?.until ?? 0;
  }

  disconnect(net, why, until) {
    for (const ws of [...this.people.values()]) {
      if (ws.deserializeAttachment()?.net !== net) continue;
      send(ws, { t: "refused", why, until });
      this.gone(ws);
      ws.close(1008, why);
    }
  }

  report(ws, me, m) {
    if (!me.lastNet) return;
    const target = me.lastNet;
    const targetId = me.lastId;
    const now = Date.now();
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM reports WHERE at < ?", now - DAY);
    if (target !== me.net) {
      sql.exec(
        "INSERT OR REPLACE INTO reports VALUES (?, ?, ?, ?)",
        target, me.net, REASONS.includes(m.reason) ? m.reason : "other", now
      );
    }
    if (me.state === "chat") me = this.endChat(me);
    me.avoid = [...me.avoid, targetId].slice(-20);
    me.lastNet = me.lastId = null;
    save(ws, me);
    send(ws, { t: "reported" });

    if (this.isBlocked(target)) this.disconnect(target, "blocked");
  }

  isBlocked(net) {
    const { n } = this.ctx.storage.sql
      .exec("SELECT COUNT(*) AS n FROM reports WHERE target = ? AND at > ?", net, Date.now() - DAY)
      .one();
    return n >= REPORTS_TO_BLOCK;
  }

  /** Eight messages in a burst, then about one a second. */
  allow(id, cost) {
    const now = Date.now();
    const b = this.buckets.get(id) || { left: 8, at: now };
    b.left = Math.min(8, b.left + (now - b.at) / 1000);
    b.at = now;
    this.buckets.set(id, b);
    if (b.left < cost) return false;
    b.left -= cost;
    return true;
  }

  async hash(ip) {
    const bytes = new TextEncoder().encode(this.salt + ip);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return [...digest.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
}

function compatible(a, b) {
  if (a.topic !== b.topic && a.topic !== "any" && b.topic !== "any") return false;
  if (a.avoid.includes(b.id) || b.avoid.includes(a.id)) return false;
  const justMet = a.lastId === b.id || b.lastId === a.id;
  return !(justMet && Date.now() - Math.max(a.endedAt || 0, b.endedAt || 0) < REMATCH_PAUSE);
}
const opposite = (a, b) => (a === "bull" && b === "bear") || (a === "bear" && b === "bull");
const save = (ws, me) => { try { ws.serializeAttachment(me); } catch {} };
function send(ws, data) { try { ws?.send(JSON.stringify(data)); } catch {} }
