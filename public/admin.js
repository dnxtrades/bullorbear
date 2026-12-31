const $ = (id) => document.getElementById(id);
const ERRORS = {
  off: "This page is off. Add a secret named ADMIN_PASSWORD, with at least 12 characters, to bullorbear-lobby in Cloudflare.",
  password: "That password isn't right.",
  wait: "Too many wrong passwords. Try again in 15 minutes.",
};
const REASONS = { scam: "scam", abuse: "abuse", sexual: "sexual messages", underage: "seems under 18", other: "something else" };
const when = (ms) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
let password = ""; // kept only while this page is open

async function call(body) {
  $("note").textContent = "";
  let data, ok = false;
  try {
    const res = await fetch("/api/admin", {
      method: body ? "POST" : "GET",
      headers: { Authorization: "Bearer " + encodeURIComponent(password) },
      body: body && JSON.stringify(body),
    });
    ok = res.ok;
    data = await res.json();
  } catch {}
  if (!ok) { $("note").textContent = ERRORS[data?.error] || "Couldn't load this. Try again."; return; }
  $("login").hidden = true;
  $("panel").hidden = false;
  $("now").textContent = `${data.online} online, ${data.chats} chats, ${data.waiting} waiting.`;
  list("bans", data.bans, data.you, "Unban", (b) => `Until ${when(b.until)}`, "Nobody is banned.");
  list("reports", data.reports, data.you, "Clear reports", (r) =>
    `${r.n} of ${data.needed} reports needed for a block: ${r.reasons.split(",").map((x) => REASONS[x] || x).join(", ")}`, "No reports.");
}

function list(id, rows, you, action, describe, empty) {
  $(id).replaceChildren(...rows.map((row) => {
    const li = document.createElement("li"), div = document.createElement("div"), small = document.createElement("small"), button = document.createElement("button");
    div.textContent = "Network " + row.net.slice(0, 8) + (row.net === you ? " (the one you're on now)" : "");
    small.textContent = describe(row);
    div.append(small);
    button.className = "plain";
    button.textContent = action;
    button.onclick = () => { button.disabled = true; call({ unban: row.net }); };
    li.append(div, button);
    return li;
  }));
  if (!rows.length) { const li = document.createElement("li"); li.textContent = empty; $(id).append(li); }
}

$("login").addEventListener("submit", (e) => { e.preventDefault(); password = $("password").value; call(); });
$("refresh").onclick = () => call();
