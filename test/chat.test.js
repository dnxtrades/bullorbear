// Needs `npm run dev` running in another terminal.
import assert from "node:assert";
import WebSocket from "ws";
const URL_ = process.env.URL_ || "ws://localhost:8788/ws";
const origin = URL_.replace(/^ws/, "http").replace("/ws", "");
const all = [];
async function person(ip, device) {
  const ws = new WebSocket(URL_, { origin, headers: { ...(ip && { "CF-Connecting-IP": ip }), ...(device && { Cookie: `device=${device}` }) } });
  all.push(ws);
  const queue = [], waiting = [];
  ws.on("message", (d) => { const m = JSON.parse(d); const w = waiting.findIndex((x) => x.t === m.t); w >= 0 ? waiting.splice(w, 1)[0].ok(m) : queue.push(m); });
  await new Promise((ok, no) => { ws.on("open", ok); ws.on("error", no); });
  return {
    ws, has: (t) => queue.some((m) => m.t === t),
    send: (m) => ws.send(JSON.stringify(m)),
    get: (t) => { const i = queue.findIndex((m) => m.t === t); if (i >= 0) return Promise.resolve(queue.splice(i, 1)[0]);
      return new Promise((ok, no) => { waiting.push({ t, ok }); setTimeout(() => no(new Error("no " + t)), 4000).unref(); }); },
  };
}
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

const [a, b, c, d] = [await person(), await person(), await person(), await person()];
a.send({ t: "find", topic: "crypto", stance: "bull" }); await a.get("waiting");
d.send({ t: "find", topic: "stocks", stance: "bear" }); await d.get("waiting"); // topics kept apart
b.send({ t: "find", topic: "crypto", stance: "bear" });
const [ma, mb] = [await a.get("matched"), await b.get("matched")];
assert.equal(ma.stance, "bear"); assert.equal(mb.stance, "bull"); assert.equal(ma.prompt, mb.prompt);
a.send({ t: "msg", text: "hi $BTC" });
assert.equal((await b.get("msg")).text, "hi $BTC"); await a.get("sent");
a.send({ t: "msg", text: "see scam.com" });
assert.equal((await a.get("rejected")).why, "link"); await nap(150); assert(!b.has("msg"));
// Skipping: both look again, and aren't put back together
a.send({ t: "find", topic: "crypto", stance: "bull" }); await b.get("left"); await a.get("waiting");
b.send({ t: "find", topic: "crypto", stance: "bear" }); await b.get("waiting");
// c is bullish: b (bearish) must win over a (bullish), though a waited longer
c.send({ t: "find", topic: "crypto", stance: "bull" });
assert.equal((await c.get("matched")).stance, "bear"); await b.get("matched");
b.ws.close(); await c.get("left");
c.send({ t: "report", reason: "scam" }); await c.get("reported");
// Flooding
c.send({ t: "find", topic: "stocks", stance: "bull" }); await c.get("matched"); await d.get("matched");
await nap(3000);
for (let i = 0; i < 15; i++) d.send({ t: "msg", text: "x" + i });
assert.equal((await d.get("rejected")).why, "fast");
// Other sites can't connect
await assert.rejects(new Promise((ok, no) => new WebSocket(URL_, { origin: "https://evil.example" }).on("open", ok).on("error", no)));
all.forEach((w) => w.close()); await nap(300);
// Threats: chat ends, sender is banned, message never arrives
const rnd = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250)).join(".")}`;
const [ipE, ipG] = [rnd(), rnd()];
async function pair(ip, device) {
  const [x, y] = [await person(ip, device), await person()];
  x.send({ t: "find", topic: "crypto", stance: "bull" }); await x.get("waiting");
  y.send({ t: "find", topic: "crypto", stance: "bear" }); await y.get("matched"); await x.get("matched");
  return [x, y];
}
const [e, f] = await pair(ipE);
e.send({ t: "msg", text: "I want to kill myself after this trade" });
await e.get("support"); await f.get("msg"); assert(!f.has("support"));
e.send({ t: "msg", text: "holy shit" }); assert.equal((await f.get("msg")).text, "holy s***");
e.send({ t: "msg", text: "k y s" });
const ban = await e.get("refused");
assert.equal(ban.why, "banned"); assert.match(ban.banId, /^BB-[2-9A-Z]{6}$/);
assert.equal((await f.get("left")).why, "banned"); assert(!f.has("msg"));
const again = await (await person(ipE)).get("refused");
assert.equal(again.why, "network_banned"); assert.equal(again.banId, ban.banId);
// Without a cookie, on IPv6, another phone on the same Wi-Fi has its own address but shares the ban
const wifi = `2a02:${[0, 0, 0].map(() => Math.floor(Math.random() * 65535).toString(16)).join(":")}`;
const [v6] = await pair(wifi + ":a:b:c:d");
const phone2 = await person(wifi + ":1:2:3:4"); await phone2.get("hello");
v6.send({ t: "msg", text: "kys" });
assert.equal((await phone2.get("refused")).banId, (await v6.get("refused")).banId);
assert.equal((await (await person(wifi + ":9:9:9:9")).get("refused")).why, "network_banned");
// With cookies, only that browser is banned, on any network
const id = () => crypto.randomUUID();
const [phoneA, phoneB, home] = [id(), id(), rnd()];
const [pa] = await pair(home, phoneA);
const pb = await person(home, phoneB); await pb.get("hello");
pa.send({ t: "msg", text: "kys" });
const banA = await pa.get("refused");
await nap(200); assert(!pb.has("refused")); assert.equal(pb.ws.readyState, 1);
await (await person(home, phoneB)).get("hello");
const elsewhere = await (await person(rnd(), phoneA)).get("refused");
assert.equal(elsewhere.why, "banned"); assert.equal(elsewhere.banId, banA.banId);
// Coming back with fresh browsers pauses the network after five bans
for (let i = 0; i < 4; i++) { const [again] = await pair(home, id()); again.send({ t: "msg", text: "kys" }); await again.get("refused"); }
assert.equal((await (await person(home, id())).get("refused")).why, "network_paused");
all.forEach((w) => w.close()); await nap(300);
const [g, h] = await pair(ipG);
g.send({ t: "msg", text: "send nudes" }); assert.equal((await g.get("rejected")).why, "strike");
g.send({ t: "msg", text: "send nudes" }); assert.equal((await g.get("refused")).why, "banned"); assert(!h.has("msg"));
all.forEach((w) => w.close());
// Admin page: needs the password, and lifts a ban
const admin = (pass, body, id = "") => fetch(origin + "/api/admin?id=" + id, { method: body ? "POST" : "GET", headers: { Authorization: "Bearer " + pass, "CF-Connecting-IP": ipE }, body: body && JSON.stringify(body) });
if ((await admin("wrong")).status !== 404) { // off unless ADMIN_PASSWORD is set in worker/.dev.vars
  const state = await (await admin("test-password-123")).json();
  assert(state.bans.some((x) => state.you.includes(x.net) && x.id === ban.banId && x.why === "threat"));
  const found = await (await admin("test-password-123", null, ban.banId.toLowerCase().replace("-", "%20"))).json();
  assert.equal(found.bans.length, 1); assert.equal(found.bans[0].id, ban.banId);
  assert.equal((await (await admin("test-password-123", null, "BB-222222")).json()).bans.length, 0);
  assert(!(await (await admin("test-password-123", { unban: state.you[1] })).json()).bans.some((x) => state.you.includes(x.net)));
  const back = await person(ipE); assert((await back.get("hello")).online > 0); back.ws.close();
  for (let i = 0; i < 5; i++) assert.equal((await admin("wrong")).status, 401);
  assert.equal((await admin("test-password-123")).status, 429);
  console.log("admin: ok");
}
console.log("chat: ok");
process.exit(0);
