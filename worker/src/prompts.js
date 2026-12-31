const crypto = [
  "What would have to happen for you to change your mind about Bitcoin?",
  "Which coin do you think people will be embarrassed to have held?",
  "What's the worst trade you ever made, and what did it teach you?",
  "Self-custody or exchange: where do you actually keep it, and why?",
  "Is there a crypto product you use that isn't about trading?",
  "Do four-year cycles still mean anything?",
];
const stocks = [
  "Which company would you hold for ten years without looking?",
  "What's the most overrated stock everyone you know owns?",
  "Index funds or picking your own: what convinced you?",
  "What do you check first before you buy a company?",
  "What was your worst sell, and why did you do it?",
  "Is the market too expensive, or do people just always say that?",
];
const any = [
  "You have to put everything in one asset for ten years. Which one?",
  "What do you believe about markets that most people don't?",
  "Gold, Bitcoin or an index fund: which would you give a newborn?",
  "What's the last thing that changed your mind about a trade?",
];
// Mixed in around New Year, from 31 December to 14 January.
function newYear(now) {
  const [month, day] = [now.getUTCMonth(), now.getUTCDate()];
  if (!(month === 11 && day === 31) && !(month === 0 && day <= 14)) return [];
  const year = month === 11 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  return [
    `What's your boldest market call for ${year}?`,
    `What was your best decision of ${year - 1}, and was it luck?`,
    `Which popular trade falls apart in ${year}?`,
    `What's your trading resolution for ${year}, and will it last until February?`,
  ];
}

export function promptFor(topic, now = new Date()) {
  const usual = topic === "crypto" ? crypto : topic === "stocks" ? stocks : any;
  const list = [...usual, ...newYear(now)];
  return list[Math.floor(Math.random() * list.length)];
}
