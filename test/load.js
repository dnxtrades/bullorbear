// Simulated crowd, for a local `npm run dev` only: node test/load.js [people] [seconds]
import WebSocket from "ws";
const PEOPLE = +process.argv[2] || 1000, SECONDS = +process.argv[3] || 20, EVERY = 5000;
const pick = (l) => l[Math.floor(Math.random() * l.length)];
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
let matched = 0, sent = 0, got = 0, failed = 0, closed = 0; const waits = [], delays = [];
const everyone = [];
async function join(i) {
  const ws = new WebSocket("ws://localhost:8788/ws", { origin: "http://localhost:8788", headers: { "CF-Connecting-IP": `10.${i >> 16 & 255}.${i >> 8 & 255}.${i & 255}` } });
  let since;
  const find = () => { since = Date.now(); ws.send(JSON.stringify({ t: "find", topic: pick(["crypto", "stocks", "any"]), stance: pick(["bull", "bear", "unsure"]) })); };
  ws.on("open", find).on("error", () => failed++).on("close", () => closed++);
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    if (m.t === "matched") { matched++; waits.push(Date.now() - since); ws.chat = true; }
    else if (m.t === "left") { ws.chat = false; find(); }
    else if (m.t === "msg") { got++; delays.push(Date.now() - +m.text.split(" ").pop()); }
  });
  const timer = setInterval(() => {
    if (ws.readyState !== 1 || !ws.chat) return;
    if (Math.random() < 0.05) { ws.chat = false; return find(); }
    sent++; ws.send(JSON.stringify({ t: "msg", text: `I think BTC goes higher this year, honestly ${Date.now()}` }));
  }, EVERY * (0.7 + Math.random() * 0.6));
  everyone.push({ ws, timer });
}
const pct = (l, p) => l.sort((a, b) => a - b)[Math.floor(l.length * p)] ?? "-";
const start = Date.now();
for (let i = 0; i < PEOPLE; i++) { join(i); if (i % 25 === 24) await nap(40); }
await nap(SECONDS * 1000);
const secs = (Date.now() - start) / 1000;
console.log(`${PEOPLE} people: failed ${failed}, dropped ${closed}, matches ${matched / 2}, messages ${sent} sent / ${got} delivered (${(sent / secs).toFixed(0)}/s)`);
console.log(`wait for a match: half under ${pct(waits, .5)} ms, 95% under ${pct(waits, .95)} ms. Message delay: half ${pct(delays, .5)} ms, 95% ${pct(delays, .95)} ms`);
everyone.forEach(({ ws, timer }) => { clearInterval(timer); ws.terminate(); });
process.exit(0);
