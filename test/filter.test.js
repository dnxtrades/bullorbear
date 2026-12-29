import assert from "node:assert";
import { clean, findProblem } from "../worker/src/filter.js";
const blocked = ["go to example.com", "https://x.y", "t.me/pump", "join discord.gg/abc", "bit.ly/abc", "me at gmail dot com", "a.b@mail.com",
  "@cryptoking dm", "my handle: @foo_bar", "+36 30 123 4567", "555-123-4567",
  "0x" + "a1".repeat(20), "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "1BoatSLRHtKNngkdXEeobR76b53LETtpyT", "exam\u200bple.com"];
const fine = ["BTC to 100000-120000 by June?", "I bought BRK.B at 450.25", "ETH/BTC is at 0.031", "1,250,000,000 market cap", "up 5% @ 92k",
  "sold it.me too", "$NVDA P/E is 45.3, down from 60", "2020 2021 2022 were wild", "lost $10,000.00 on LUNA", "I think so.Not sure though", "S&P 500 at 6,852.34 vs 6,790.10"];
for (const t of blocked) assert(findProblem(clean(t)), "should block: " + t);
for (const t of fine) assert.equal(findProblem(clean(t)), null, "should allow: " + t);
console.log("filter: ok");
