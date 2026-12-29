// Stops the usual ways a chat turns into a scam: links, contacts, wallet addresses.
const RULES = [
  ["wallet", /\b0x[a-f0-9]{40,64}\b/i],
  ["wallet", /\bbc1[a-z0-9]{25,60}\b/i],
  // Base58 (Bitcoin, Solana, Tron). Needs a digit, a capital and a lowercase letter.
  ["wallet", /\b(?=[^\s]*\d)(?=[^\s]*[A-Z])(?=[^\s]*[a-z])[1-9A-HJ-NP-Za-km-z]{26,44}\b/],
  ["email", /[\w.+-]+\s*(?:@|\(at\)|\[at\])\s*[\w-]+\s*(?:\.|\(dot\)|\[dot\])\s*[a-z]{2,}/i],
  ["link", /\bhttps?:|\bwww\./i],
  ["link", /\b(?:t|wa|telegram)\.me\b|\bdiscord\.gg\b/i],
  ["link", /\b[a-z0-9-]+\s?\.\s?(?:com|net|org|io|xyz|gg|finance)\b/i],
  ["link", /\b[a-z0-9-]+\.[a-z]{2,}\/\S/i],
  ["link", /\b(?:dot|\(dot\)|\[dot\])\s*(?:com|net|org|io|xyz|gg)\b/i],
  ["handle", /(?:^|[\s:(])@[a-z0-9_.]{3,}/i],
  ["phone", /\+\s?\d(?:[\s().-]?\d){7,14}\b/],
  ["phone", /(?:^|\s)\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/],
];

export const MAX_LENGTH = 500;

export function clean(text) {
  return String(text)
    .normalize("NFKC")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_LENGTH);
}

export function findProblem(text) {
  for (const [name, re] of RULES) if (re.test(text)) return name;
  return null;
}
