import assert from "node:assert";
import { groups, pick } from "../worker/src/prices.js";
const coin = (name, markPx, prevDayPx, more) => [{ name, szDecimals: 2, maxLeverage: 10, ...more }, { markPx, prevDayPx, midPx: null, dayNtlVlm: "1" }];
const answer = (rows) => [{ universe: rows.map((r) => r[0]) }, rows.map((r) => r[1])];
const got = pick(answer([coin("SOL", "62.5", "50"), coin("kPEPE", "0.01", "0.01"), coin("BTC", "50751.0", "50000.0"), coin("ETH", "1640", "0.0"), coin("XRP", null, "1"), coin("BNB", "470", "480", { isDelisted: true })]), groups.crypto);
assert.deepEqual(got.map((c) => c.symbol), ["BTC", "ETH", "SOL"]); // our order, only coins with a price
assert.equal(got[0].price, 50751); assert.equal(got[0].change.toFixed(3), "1.502");
assert.equal(got[1].change, null); assert.equal(got[2].change, 25);
assert.deepEqual(pick(answer(["DOGE", "BNB", "XRP", "HYPE", "SOL", "ETH", "BTC"].map((n) => coin(n, "2", "1"))), groups.crypto).map((c) => c.symbol), ["BTC", "ETH", "SOL", "HYPE", "BNB"]);
const xyz = answer([coin("xyz:XYZ100", "28000", "27000"), coin("xyz:TSLA", "300", "310"), coin("xyz:NVDA", "160", "160"), coin("xyz:SP500", "7500", "7400")]);
assert.deepEqual(pick(xyz, groups.indexes).map((r) => [r.symbol, r.price, r.index]), [["S&P 500", 7500, true], ["Nasdaq 100", 28000, true]]);
assert.deepEqual(pick(xyz, groups.stocks).map((r) => r.symbol), ["NVDA", "TSLA"]);
assert.equal(pick(answer(Object.keys(groups.stocks.names).map((n) => coin(n, "2", "1"))), groups.stocks).at(-1).symbol, "SPCX"); // none cut off
console.log("prices: ok");
