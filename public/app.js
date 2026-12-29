const $ = (id) => document.getElementById(id);
const STANCE = { bull: "Bullish", bear: "Bearish", unsure: "Not sure" };
const HINT = {
  bull: "We'll look for someone bearish first.",
  bear: "We'll look for someone bullish first.",
  unsure: "We'll pair you with whoever is waiting.",
};
const REJECTED = {
  wallet: "Not sent: wallet addresses aren't allowed here.",
  email: "Not sent: email addresses aren't allowed here.",
  link: "Not sent: links and web addresses aren't allowed here.",
  handle: "Not sent: usernames aren't allowed here.",
  phone: "Not sent: that looks like a phone number.",
  fast: "Not sent: you're going too fast. Wait a moment and try again.",
};
const REFUSED = {
  blocked: ["You're blocked for now", "People on your network were reported several times. Blocks end within 24 hours."],
  too_many: ["Too many open chats", "Close some of your other BullOrBear tabs, then try again."],
};

let ws, want = null, mode = "home", retry, slow, typingOff, typingAt = 0, refused = false;

const pick = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const emit = (data) => ws?.readyState === 1 && ws.send(JSON.stringify(data));

function connect() {
  if (ws && ws.readyState < 2) return;
  const s = (ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws"));
  s.onopen = () => want && emit({ t: "find", ...want });
  s.onmessage = (e) => { if (e.data !== "pong") receive(JSON.parse(e.data)); };
  s.onclose = () => {
    if (ws !== s || refused) return;
    if (mode === "chat") endChat("Your connection dropped, so the chat ended.");
    if (mode === "looking") { other("Reconnecting", "Your connection dropped. Trying again."); setTimeout(connect, 2000); }
  };
}
setInterval(() => ws?.readyState === 1 && ws.send("ping"), 30000);

function receive(m) {
  if (m.online) $("online").textContent = m.online === 1 ? "You're the only one here" : `${m.online} people here`;
  if (m.t === "matched") startChat(m);
  else if (m.t === "msg") { showTyping(false); addMessage(m.text, "them"); }
  else if (m.t === "sent") addMessage(m.text, "me");
  else if (m.t === "typing") showTyping(m.on);
  else if (m.t === "left" && mode === "chat") endChat("They left the chat.");
  else if (m.t === "reported") status("Reported. Thanks for telling us.");
  else if (m.t === "rejected") {
    status(REJECTED[m.why], true);
    if (!$("text").value) { $("text").value = m.text || ""; grow(); }
  } else if (m.t === "refused") {
    refused = true;
    showHome();
    hint(REFUSED[m.why].join(". "), true);
  }
}

/* Home */
function hint(text, warn = false) { $("hint").textContent = text; $("hint").classList.toggle("warn", warn); }
function other(title, note) { $("looking-title").textContent = title; $("looking-note").textContent = note; }

function look(next) {
  want = next || { stance: pick("stance"), topic: pick("topic") };
  refused = false;
  mode = "looking";
  $("chat").hidden = $("ticket").hidden = true;
  $("home").hidden = $("looking").hidden = false;
  $("widen").hidden = true;
  other("Looking for someone", "Keep this tab open. The chat starts as soon as someone turns up.");
  $("cancel").focus({ preventScroll: true });
  clearInterval(retry); clearTimeout(slow);
  retry = setInterval(() => emit({ t: "find", ...want }), 15000);
  slow = setTimeout(() => {
    other("Still looking", want.topic === "any" ? "It's quiet right now. Send a friend the link, or keep waiting." : `Nobody else is waiting to talk about ${want.topic} right now.`);
    $("widen").hidden = want.topic === "any";
  }, 20000);
  if (ws?.readyState === 1) emit({ t: "find", ...want }); else connect();
}

function showHome() {
  mode = "home"; want = null;
  clearInterval(retry); clearTimeout(slow);
  $("chat").hidden = $("looking").hidden = true;
  $("home").hidden = $("ticket").hidden = false;
  hint(HINT[pick("stance")]);
}

$("ticket").addEventListener("change", () => hint(HINT[pick("stance")]));
$("ticket").addEventListener("submit", (e) => { e.preventDefault(); look(); });
$("cancel").onclick = () => { emit({ t: "leave" }); showHome(); $("ticket").querySelector(".go").focus(); };
$("widen").onclick = () => {
  document.querySelector("input[name=topic][value=any]").checked = true;
  look({ ...want, topic: "any" });
};

/* Chat */
function startChat(m) {
  mode = "chat";
  clearInterval(retry); clearTimeout(slow);
  $("home").hidden = true;
  $("chat").hidden = false;
  $("chat").classList.remove("ended");
  $("side-me").dataset.stance = want.stance;
  $("side-them").dataset.stance = m.stance;
  $("me-stance").textContent = STANCE[want.stance];
  $("them-stance").textContent = STANCE[m.stance];
  $("log").replaceChildren();
  const q = document.createElement("p");
  q.className = "prompt";
  q.textContent = m.prompt;
  $("log").append(q);
  status("You're connected. Say hi or answer the question.");
  setComposer(true);
  $("report").hidden = false;
  $("text").value = ""; grow();
  $("text").focus();
}

function endChat(text) {
  mode = "ended";
  if ($("report-box").open && ws?.readyState !== 1) $("report-box").close("cancel");
  $("chat").classList.add("ended");
  $("report").hidden = ws?.readyState !== 1;
  setComposer(false);
  showTyping(false);
  status(text);
  if (!$("report-box").open) $("next").focus();
}

function setComposer(on) { $("text").disabled = $("composer").querySelector(".send").disabled = !on; }
function status(text, warn = false) { $("status").textContent = text; $("status").classList.toggle("warn", warn); }

function addMessage(text, who) {
  const log = $("log");
  const stick = who === "me" || log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  const p = document.createElement("p");
  p.className = "msg " + who;
  p.dataset.stance = $("side-" + who).dataset.stance;
  const name = document.createElement("span");
  name.className = "sr";
  name.textContent = who === "me" ? "You: " : "Them: ";
  p.append(name);
  // Tickers such as $BTC stand out.
  for (const part of text.split(/(\$[A-Za-z][A-Za-z0-9.]{0,9}\b)/)) {
    if (/^\$[A-Za-z]/.test(part)) { const b = document.createElement("b"); b.textContent = part; p.append(b); }
    else p.append(part);
  }
  log.append(p);
  status("");
  if (stick) log.scrollTop = log.scrollHeight;
}

function showTyping(on) {
  clearTimeout(typingOff);
  if (on) { status("They're typing"); typingOff = setTimeout(() => showTyping(false), 5000); }
  else if ($("status").textContent === "They're typing") status("");
}

function grow() { const t = $("text"); t.style.height = "auto"; t.style.height = t.scrollHeight + 4 + "px"; }

$("text").addEventListener("input", () => {
  grow();
  if (Date.now() - typingAt > 3000) { typingAt = Date.now(); emit({ t: "typing", on: true }); }
});
$("text").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("composer").requestSubmit(); }
});
$("composer").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("text").value.trim();
  if (!text || mode !== "chat") return;
  emit({ t: "msg", text });
  typingAt = 0;
  $("text").value = ""; grow();
  $("text").focus();
});
$("next").onclick = () => look(want);
$("quit").onclick = () => { emit({ t: "leave" }); showHome(); };
$("report").onclick = () => $("report-box").showModal();
$("report-box").addEventListener("close", () => {
  if ($("report-box").returnValue !== "send") return;
  emit({ t: "report", reason: pick("reason") });
  endChat("Sending your report.");
  $("report").hidden = true;
});

/* Prices */
function money(n) {
  const digits = n >= 1000 ? { maximumFractionDigits: 0 } : n >= 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumSignificantDigits: 4 };
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, ...digits });
}

function coinList(coins) {
  const ul = document.createElement("ul");
  for (const c of coins) {
    const li = document.createElement("li");
    li.title = c.name;
    const add = (tag, text, cls = "") => { const el = document.createElement(tag); el.textContent = text; el.className = cls; li.append(el, " "); };
    add("b", c.symbol);
    add("span", money(c.price));
    if (c.change !== null) {
      const up = c.change >= 0;
      add("span", `${up ? "▲" : "▼"} ${Math.abs(c.change).toFixed(2)}%`, up ? "up" : "down");
    }
    ul.append(li);
  }
  return ul;
}

async function loadPrices() {
  if (document.hidden && !$("ticker").hidden) return;
  let coins = [];
  try { coins = (await (await fetch("/api/prices")).json()).coins; } catch {}
  $("ticker").hidden = !coins.length;
  if (!coins.length) return;
  // Two copies, so the strip can loop without a gap.
  const copy = coinList(coins);
  copy.setAttribute("aria-hidden", "true");
  $("tape").replaceChildren(coinList(coins), copy);
  $("tape").style.animationDuration = $("tape").scrollWidth / 2 / 45 + "s";
}
$("pause").onclick = () => {
  const paused = $("ticker").classList.toggle("paused");
  $("pause").setAttribute("aria-label", paused ? "Play prices" : "Pause prices");
};
loadPrices();
setInterval(loadPrices, 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => document.hidden || loadPrices());

connect();
