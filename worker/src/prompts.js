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
export function promptFor(topic) {
  const list = topic === "crypto" ? crypto : topic === "stocks" ? stocks : any;
  return list[Math.floor(Math.random() * list.length)];
}
