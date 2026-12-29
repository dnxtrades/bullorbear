import assert from "node:assert";
import { judge } from "../worker/src/language.js";
const expect = (action, list) => { for (const t of list) assert.equal(judge(t).action, action, `${action}: ${t}`); };
expect("ban", ["kys", "K.Y.S", "k y s lol", "kill yourself", "go kill urself", "just k1ll yourself", "you should kill yourself", "I'll kill you", "im gonna kill u", "I will find you.", "I'll find you and hurt you", "I'm going to rape you", "i hope you die", "n1gger", "f a g g o t", "faggots"]);
expect("strike", ["send nudes", "Send me your nudes"]);
expect("block", ["this coin can go die", "fuck you", "fuck off", "you're a piece of shit", "you retard", "these fees rape you", "you'll kill yourself trading 100x"]);
expect("ok", ["please don't kill yourself over a trade", "never kill yourself", "I'll find you a better broker", "I'll find you the chart.", "I'll kill it this year", "Niger exports uranium", "a chink in the armor", "my Maine Coon", "I hope you do well", "I want to kill myself", "sold my shitcoins", "class assets at Dickens", "cocktail", "as I said, pass", "Scunthorpe", "$SKYS is up", "the sky's the limit", "keys", "2**7 is 128", "a s it goes", "that will be fun", "snigger", "Analysts at Goldman"]);
const masked = { "f*ck this": "f*** this", "fuuuck": "f*****", "sh1t trade": "s*** trade", "what the f u c k": "what the f******", "This coin is a piece of shit": "This coin is a piece of s***",
  "FUCKING hell": "F****** hell", "shitcoin season": "shitcoin season", "long Dick's Sporting Goods": "long Dick's Sporting Goods", "I want fuck you money": "I want fuck you money", "as is, with a bass": "as is, with a bass", "lost $5 to $7": "lost $5 to $7" };
for (const [a, b] of Object.entries(masked)) assert.equal(judge(a).text, b);
for (const t of ["I want to kill myself", "i feel suicidal", "I just want to die", "I'd be better off dead"]) assert(judge(t).support, t);
for (const t of ["killing it", "this trade is suicidal", "bears want to see it die"]) assert(!judge(t).support, t);
const start = performance.now(); for (const t of ["f".repeat(500), "f ".repeat(250), "s_".repeat(250), "ass".repeat(166), "m" + "*".repeat(499), "f_".repeat(250), "i " + "gonna ".repeat(80), "9".repeat(500)]) judge(t);
assert(performance.now() - start < 200, "too slow");
console.log("language: ok");
