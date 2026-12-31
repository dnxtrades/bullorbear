// Market prices from Hyperliquid's public API. No key needed. They are the prices
// of its perpetual futures, which follow the real ones closely and never close.
//
// Each group is one request. The first `show` names that Hyperliquid lists are
// shown, in this order; any after that are spares.
const GROUPS = [
  { id: "indexes", dex: "xyz", show: 2, index: true, names: { "xyz:SP500": ["S&P 500", "S&P 500 index"], "xyz:XYZ100": ["Nasdaq 100", "Nasdaq 100 index"] } },
  { id: "crypto", dex: "", show: 10, names: {
    BTC: ["BTC", "Bitcoin"], ETH: ["ETH", "Ethereum"], BNB: ["BNB", "BNB"], XRP: ["XRP", "XRP"], SOL: ["SOL", "Solana"], TRX: ["TRX", "TRON"],
    HYPE: ["HYPE", "Hyperliquid"], ZEC: ["ZEC", "Zcash"], DOGE: ["DOGE", "Dogecoin"], XMR: ["XMR", "Monero"], ADA: ["ADA", "Cardano"], LINK: ["LINK", "Chainlink"],
  } },
  { id: "stocks", dex: "xyz", show: 7, names: {
    "xyz:NVDA": ["NVDA", "Nvidia"], "xyz:AAPL": ["AAPL", "Apple"], "xyz:MSFT": ["MSFT", "Microsoft"], "xyz:GOOGL": ["GOOGL", "Alphabet"],
    "xyz:AMZN": ["AMZN", "Amazon"], "xyz:META": ["META", "Meta"], "xyz:TSLA": ["TSLA", "Tesla"],
  } },
];
const URL_ = "https://api.hyperliquid.xyz/info";

const MINUTE = 60 * 1000;
const REFRESH = MINUTE;
const RETRY = MINUTE / 2;
const WAIT_FOR_NEW = 5 * MINUTE; // older than this, get new prices before answering
const TOO_OLD = 15 * MINUTE;     // older than this, leave the group out

export class Prices {
  constructor(storage, env) { this.storage = storage; this.env = env; this.nextTry = 0; }

  async get() {
    this.saved ??= (await this.storage.get("markets")) || {}; // group id -> { at, rows }
    const now = Date.now();
    const age = now - Math.min(...GROUPS.map((g) => this.saved[g.id]?.at ?? 0));
    if (age > REFRESH && now >= this.nextTry) {
      this.nextTry = now + RETRY;
      this.loading = this.load().finally(() => (this.loading = null));
    }
    if (this.loading && age > WAIT_FOR_NEW) await this.loading;

    const fresh = GROUPS.map((g) => this.saved[g.id]).filter((s) => s && Date.now() - s.at < TOO_OLD);
    if (!fresh.length) return Response.json({ coins: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
    return Response.json(
      { at: Math.min(...fresh.map((s) => s.at)), coins: fresh.flatMap((s) => s.rows) },
      { headers: { "Cache-Control": "public, max-age=30" } }
    );
  }

  /** One request for each part of Hyperliquid. If one fails, the other still updates. */
  async load() {
    await Promise.all([...new Set(GROUPS.map((g) => g.dex))].map(async (dex) => {
      try {
        const res = await fetch(this.env.PRICE_URL || URL_, {
          method: "POST",
          headers: { "Content-Type": "application/json", "User-Agent": "BullOrBear/1.0" },
          body: JSON.stringify({ type: "metaAndAssetCtxs", ...(dex && { dex }) }),
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) throw new Error("answered " + res.status);
        const answer = await res.json();
        for (const group of GROUPS.filter((g) => g.dex === dex)) {
          const rows = pick(answer, group);
          if (rows.length) this.saved[group.id] = { at: Date.now(), rows };
        }
      } catch (e) { console.error(`prices ${dex || "crypto"}:`, e.message); }
    }));
    await this.storage.put("markets", this.saved);
  }
}

/** The answer is [{ universe: [{ name }] }, [{ markPx, prevDayPx }]], in matching order, with numbers as text. */
export function pick([{ universe }, contexts], { names, show, index }) {
  const found = new Map(universe.map((asset, i) => [asset.name, asset.isDelisted ? null : contexts[i]]));
  return Object.entries(names).flatMap(([key, [symbol, name]]) => {
    const price = Number(found.get(key)?.markPx);
    const before = Number(found.get(key)?.prevDayPx);
    if (!(price > 0)) return [];
    return [{ symbol, name, price, change: before > 0 ? (price / before - 1) * 100 : null, ...(index && { index }) }];
  }).slice(0, show);
}
export const groups = Object.fromEntries(GROUPS.map((g) => [g.id, g]));
