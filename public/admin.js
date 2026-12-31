const $ = (id) => document.getElementById(id);
const ERRORS = {
  off: "This page is off. Add a secret named ADMIN_PASSWORD, with at least 12 characters, to bullorbear-lobby in Cloudflare.",
  password: "That password isn't right.",
  wait: "Too many wrong passwords. Try again in 15 minutes.",
};
const REASONS = { scam: "scam", abuse: "abuse", sexual: "sexual messages", underage: "seems under 18", other: "something else" };
const when = (ms) => new Date(ms).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const WHY = { threat: "Threat", slur: "Slur", nudes: "Asked for nudes twice", earlier: "Banned before IDs were added" };
let password = ""; // kept only while this page is open

async function call(body) {
  $("note").textContent = $("done").textContent = "";
  let data, ok = false;
  try {
    const res = await fetch("/api/admin?id=" + encodeURIComponent($("id").value), {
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
  $("now").textContent = `${data.online} online, ${data.chats} chats, ${data.waiting} waiting, ${data.total} banned.`;
  list("bans", data.bans, data.you, "Lift ban", (b) => `${WHY[b.why] || b.why}, ${when(b.at)}${b.wide ? ", whole network" : ""}`, $("id").value.trim() ? "No ban with that ID. It may already be lifted." : "Nobody is banned.");
  list("reports", data.reports, data.you, "Clear reports", (r) =>
    `${r.n} of ${data.needed} reports needed for a block: ${r.reasons.split(",").map((x) => REASONS[x] || x).join(", ")}`, "No reports.");
}

function list(id, rows, you, action, describe, empty) {
  $(id).replaceChildren(...rows.map((row) => {
    const li = document.createElement("li"), div = document.createElement("div"), small = document.createElement("small"), button = document.createElement("button");
    div.textContent = (row.id || "Person " + row.net.slice(0, 8)) + (you.includes(row.net) ? " (you)" : "");
    small.textContent = describe(row);
    div.append(small);
    button.className = "plain";
    button.textContent = action;
    button.onclick = () => { button.disabled = true; call({ unban: row.net }).then(() => { if (row.id && !$("note").textContent) $("done").textContent = `Ban ${row.id} is lifted. They can use the site again.`; }); };
    li.append(div, button);
    return li;
  }));
  if (!rows.length) { const li = document.createElement("li"); li.textContent = empty; $(id).append(li); }
}

$("login").addEventListener("submit", (e) => { e.preventDefault(); password = $("password").value; call(); });
$("search").addEventListener("submit", (e) => { e.preventDefault(); call(); });
$("refresh").onclick = () => call();
