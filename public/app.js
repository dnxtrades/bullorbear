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
  abuse: "Not sent: that's abusive. Threats and slurs get you banned.",
  strike: "Not sent. Ask again and you'll be banned.",
  fast: "Not sent: you're going too fast. Wait a moment and try again.",
};
const REFUSED = {
  blocked: ["You're blocked for now", "Several people reported you. Blocks end within 24 hours."],
  banned: ["You're banned for threats or abuse"],
  network_banned: ["This network is banned for threats or abuse"],
  network_paused: ["This network is paused", "Several people on it were banned today. Try again tomorrow, or use another network."],
  too_many: ["Too many open chats", "Close some of your other BullOrBear tabs, then try again."],
};

let ws, want = null, mode = "home", retry, slow, typingOff, typingAt = 0, refused = false, failures = 0, reconnect, ready = false;
const TITLE = document.title;

const pick = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const emit = (data) => ws?.readyState === 1 && ws.send(JSON.stringify(data));

function connect() {
  clearTimeout(reconnect);
  if (!ready) return;
  if (ws && ws.readyState < 2) return;
  const s = (ws = new WebSocket(location.origin.replace(/^http/, "ws") + "/ws"));
  s.onopen = () => {
    failures = 0;
    if (mode !== "looking") return;
    other("Looking for someone", LOOKING);
    emit({ t: "find", ...want });
  };
  s.onmessage = (e) => { if (e.data !== "pong") receive(JSON.parse(e.data)); };
  s.onclose = () => {
    if (ws !== s || refused) return;
    if (mode === "chat") endChat("Your connection dropped, so the chat ended.");
    failures++;
    if (mode === "looking") {
      if (failures < 4) other("Connecting", "This is taking longer than usual. Trying again.");
      else other("We can't connect right now", "BullOrBear may be very busy. Keep this open and we'll keep trying.");
      // Wait longer each time, at random, so a crowd doesn't all retry at once.
      reconnect = setTimeout(connect, Math.min(30000, 1000 * 2 ** failures) * (0.5 + Math.random() / 2));
    }
  };
}
setInterval(() => ws?.readyState === 1 && ws.send("ping"), 50000);
const LOOKING = "Keep this open. The chat starts as soon as someone turns up.";

/** Shows news in the tab title while the person is on another tab. */
function nudge(text) { if (document.hidden) document.title = text; }

function receive(m) {
  if (m.online) $("online").textContent = m.online < 3 ? "" : `${m.online.toLocaleString("en-US")} people here`;
  if (m.t === "matched") { startChat(m); nudge("Match found! BullOrBear"); }
  else if (m.t === "msg") { showTyping(false); addMessage(m.text, "them"); nudge("New message, BullOrBear"); }
  else if (m.t === "sent") addMessage(m.text, "me");
  else if (m.t === "typing") showTyping(m.on);
  else if (m.t === "left" && mode === "chat") endChat(m.why === "banned" ? "This chat was ended because the other person broke the rules." : "They left the chat.");
  else if (m.t === "support") addSupport();
  else if (m.t === "reported") status("Reported. Thanks for telling us.");
  else if (m.t === "rejected") {
    status(REJECTED[m.why], true);
    if (!$("text").value) { $("text").value = m.text || ""; grow(); }
  } else if (m.t === "refused") {
    refused = true;
    showHome();
    hint(REFUSED[m.why].join(". ").replace(/\.?$/, "."), true);
    if (m.banId) showBanId(m.banId);
  }
}

/* Home */
function hint(text, warn = false) { $("hint").textContent = text; $("hint").classList.toggle("warn", warn); }
/** What a banned person needs to ask for the ban to be lifted. */
function showBanId(id) {
  const box = document.createElement("span");
  box.className = "ban";
  const code = document.createElement("b"), copy = document.createElement("button"), link = document.createElement("a");
  code.textContent = id;
  copy.type = "button";
  copy.className = "plain";
  copy.textContent = "Copy ID";
  copy.onclick = async () => { try { await navigator.clipboard.writeText(id); copy.textContent = "Copied"; } catch {} };
  link.href = "https://x.com/BullBearSocial";
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = "@BullBearSocial on X";
  box.append("Your ban ID: ", code, copy);
  const help = document.createElement("span");
  help.append("If you think this is a mistake, send this ID to ", link, ".");
  $("hint").append(box, help);
  $("hint").scrollIntoView({ block: "center" });
}
function other(title, note) { $("looking-title").textContent = title; $("looking-note").textContent = note; }

function look(next) {
  want = next || { stance: pick("stance"), topic: pick("topic") };
  refused = false;
  mode = "looking";
  $("chat").hidden = $("ticket").hidden = true;
  $("home").hidden = $("looking").hidden = false;
  $("widen").hidden = true;
  other("Looking for someone", LOOKING);
  $("cancel").focus({ preventScroll: true });
  clearInterval(retry); clearTimeout(slow);
  retry = setInterval(() => emit({ t: "find", ...want }), 20000);
  slow = setTimeout(() => {
    if (ws?.readyState !== 1) return;
    other("Still looking", want.topic === "any" ? "It's quiet right now. Invite a friend, or keep waiting." : `Nobody else is waiting to talk about ${want.topic} right now.`);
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
$("invite").onclick = async () => {
  const data = { title: "BullOrBear", text: "Bull or bear? Come argue with me about the market.", url: location.origin };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(data.url); $("invite").textContent = "Link copied"; setTimeout(() => ($("invite").textContent = "Invite a friend"), 2500); }
  } catch {}
};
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

/** Only the person who wrote the message sees this. */
function addSupport() {
  if (document.querySelector(".support")) return;
  const box = document.createElement("div");
  box.className = "support";
  const p = document.createElement("p");
  p.textContent = "If you're thinking about ending your life, you don't have to handle it alone. You can talk to someone now, for free. If you're in immediate danger, call your local emergency number.";
  const a = document.createElement("a");
  a.href = "https://findahelpline.com";
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "Find a helpline in your country";
  const small = document.createElement("small");
  small.textContent = "Only you can see this.";
  box.append(p, a, small);
  $("log").append(box);
  $("log").scrollTop = $("log").scrollHeight;
}

function showTyping(on) {
  clearTimeout(typingOff);
  if (on) { status("They're typing"); typingOff = setTimeout(() => showTyping(false), 6000); }
  else if ($("status").textContent === "They're typing") status("");
}

function grow() { const t = $("text"); t.style.height = "auto"; t.style.height = t.scrollHeight + 4 + "px"; }

$("text").addEventListener("input", () => {
  grow();
  if (Date.now() - typingAt > 4000) { typingAt = Date.now(); emit({ t: "typing", on: true }); }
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
    add("span", c.index ? Math.round(c.price).toLocaleString("en-US") : money(c.price));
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
setInterval(loadPrices, 2 * 60 * 1000);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  document.title = TITLE;
  loadPrices();
  // Phones close connections in the background.
  if (mode === "looking" || mode === "home") refused || connect();
});

// Makes sure this browser has its ID first, so a ban wouldn't hit the whole network.
fetch("/api/device", { cache: "no-store", signal: AbortSignal.timeout(4000) }).catch(() => {}).finally(() => { ready = true; connect(); });
