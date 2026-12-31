/**
 * Decides what happens to swearing and abuse. This file contains the words it
 * looks for, slurs included.
 *
 *   ban    threats and slurs: the chat ends and the sender is banned (`why` says which)
 *   strike blocked, and a second one within a day is a ban
 *   block  not delivered
 *   ok     delivered, with strong swear words masked
 *
 * `support` is set when someone may be talking about hurting themselves.
 * That is never a reason to block or ban.
 */
const LOOKALIKE = { a: "a@4", b: "b8", e: "e3", g: "g9", i: "i1!", l: "l1", o: "o0", s: "s$5", t: "t7", u: "uv" };

/** Matches a whole word, also written like f*ck, fuuuck, sh1t or f u c k. */
function word(w, ending = "") {
  const runs = w.match(/(.)\1*/g);
  const joined = runs.map((run, i) => {
    const c = run[0];
    const n = run.length;
    // Every way of writing a letter is distinct, which keeps matching fast.
    if (i === 0 || i === runs.length - 1) return `[${c === "s" ? "s$" : c}]{${n},}`;
    return `(?:[${LOOKALIKE[c] || c}]{${n},}|\\*{${n}})`;
  }).join("[._-]?");
  const spaced = [...w].join("[\\s._-]+");
  return `(?:${joined}${ending}|${spaced})`;
}
const anyOf = (list) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join("|")})(?![\\p{L}\\p{N}])`, "giu");

const MASK = anyOf([
  word("fuck", "(?:s|ed|er|ers|in|ing|face|wit)?"), word("motherfucker", "s?"), word("motherfucking"),
  word("shit", "(?:s|head|heads)?"), word("bullshit"), word("bitch", "(?:es|ing)?"), word("bastard", "s?"),
  word("asshole", "s?"), word("arsehole", "s?"), word("dick", "s?"), word("dickhead", "s?"), word("prick", "s?"),
  word("cock", "s?"), word("pussy"), word("cunt", "s?"), word("twat", "s?"), word("wanker", "s?"),
  word("bollocks"), word("douchebag", "s?"), word("jackass"),
]);
// Real names and ordinary phrases that contain a listed word.
const HARMLESS = /\bdick['’]?s sporting goods\b|\bmaine coons?\b|\bchinks? in\b|\bspic and span\b|\bfuck[- ]you money\b/gi;

const SLURS_BAN = anyOf([
  word("nigger", "s?"), word("nigga", "[sz]?"), word("faggot", "s?"), word("kike", "s?"), word("gook", "s?"),
  word("wetback", "s?"), word("raghead", "s?"),
]);
// Also used in harmless ways, so the message is stopped without a ban.
const SLURS_BLOCK = anyOf([
  word("tranny"), "trannies", word("chink", "s?"), word("spic", "s?"), word("coon", "s?"), word("paki", "s?"),
  word("retard", "(?:s|ed)?"),
]);
const KYS = anyOf([word("kys")]);

// The rules below run on simplified text: lowercase, no apostrophes, "u" as "you".
const I_WILL = "\\bi(?:ll| will|m going to|m gonna| am going to| am gonna|ma)";
const THREATS = [
  new RegExp(`${I_WILL} (?:fucking |come and )?(?:kill|murder|stab) you\\b`),
  new RegExp(`${I_WILL} (?:fucking )?find you(?= *(?:$|[.!?]| and (?:kill|hurt|beat|stab)))`),
  /\b(?:i|ill|im|we|well)\b[^.!?]{0,20}\brape you\b/,
  /\bhope you (?:fucking )?die\b(?! on (?:that|this) hill)/,
  /\b(?:gas the jews|heil hitler|hitler was right)\b/,
];
const YOURSELF = /\b(?:kill|hang|neck) your ?sel(?:f|ves)\b/g;
const KIND_BEFORE = /\b(?:dont|do not|never|not|please dont|not to|without|cant|shouldnt|wouldnt)(?: \w+)? $/;
const LOOSE_BEFORE = /\b(?:youll|you will|you could|you can|you might|gonna|going to|told me to|said|says)(?: \w+)? $/;

const BLOCK = [
  /\bgo die\b/, /\brape you\b/, /\bfuck (?:off|you)\b/, /\bsuck my (?:dick|cock)\b/,
  /\b(?:whore|slut)s?\b/, /\byoure? (?:are )?(?:such )?an? (?:fucking |absolute |total )?(?:piece of shit|son of a bitch)\b/,
];
const NUDES = /\bsend (?:me )?(?:your |some )?nudes\b/;

const SUPPORT = [
  /\bkill(?:ing)? my ?self\b/, /\bend(?:ing)? my (?:own )?life\b/, /\btak(?:e|ing) my own life\b/,
  /\bi (?:really |just )?(?:want to|wanna) (?:die|be dead)\b/, /\bi(?:m| am)? (?:feel |feeling )?suicidal\b/,
  /\b(?:dont|do not) (?:want to|wanna) (?:live|be alive)\b/, /\bbetter off dead\b/, /\bno reason to live\b/,
];

const LETTER = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i", "*": "" };
function simplify(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/(?<=[a-z])[013457@$!](?=[a-z])/g, (c) => LETTER[c])
    .replace(/([a-z])\1{2,}/g, "$1$1")
    .replace(/[^a-z0-9.!?]+/g, " ")
    .replace(/\bu\b/g, "you").replace(/\bur\b/g, "your").replace(/\burself\b/g, "yourself")
    .trim();
}
const has = (re, text) => { re.lastIndex = 0; return re.test(text); };

export function judge(text) {
  const checked = text.replace(HARMLESS, (m) => "_".repeat(m.length));
  const plain = simplify(checked);
  const support = SUPPORT.some((re) => re.test(plain));

  if (has(SLURS_BAN, checked)) return { action: "ban", why: "slur" };
  if (has(KYS, checked) || THREATS.some((re) => re.test(plain))) return { action: "ban", why: "threat" };
  let loose = false;
  for (const m of plain.matchAll(YOURSELF)) {
    const before = plain.slice(0, m.index);
    if (KIND_BEFORE.test(before)) continue; // "please don't kill yourself"
    if (!LOOSE_BEFORE.test(before)) return { action: "ban", why: "threat" };
    loose = true; // "you'll kill yourself with that leverage"
  }
  if (NUDES.test(plain)) return { action: "strike" };
  if (!support && (loose || has(SLURS_BLOCK, checked) || BLOCK.some((re) => re.test(plain)))) return { action: "block" };

  // Mask in the original, leaving harmless phrases alone.
  let out = "", at = 0;
  for (const m of checked.matchAll(MASK)) {
    out += text.slice(at, m.index) + text[m.index] + "*".repeat(m[0].length - 1);
    at = m.index + m[0].length;
  }
  return { action: "ok", text: out + text.slice(at), support };
}
