// The ten largest cryptocurrencies, from CoinGecko.
const SHOW = 10;
// One call every 5 minutes is about 8,900 a month; the free key allows 10,000.
const REFRESH = 5 * 60 * 1000;
const RETRY = 2 * 60 * 1000;
const TOO_OLD = 60 * 60 * 1000;
const URL_ = "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1";

// Left out: coins that only track a dollar or another coin. Empty this and
// make `tracksSomething` return false to show them.
const TRACKERS = new Set(["dai", "buidl", "usyc", "figr_heloc", "steth", "wsteth", "weth", "wbtc", "weeth", "cbbtc", "wbeth", "reth", "jitosol", "wbnb"]);
const tracksSomething = (symbol) => TRACKERS.has(symbol) || symbol.includes("usd");

export class Prices {
  constructor(storage, env) { this.storage = storage; this.env = env; this.nextTry = 0; }

  async get() {
    this.saved ??= await this.storage.get("prices");
    const now = Date.now();
    if (now >= this.nextTry && (!this.saved || now - this.saved.at > REFRESH)) {
      this.nextTry = now + RETRY;
      this.loading = this.load().catch((e) => console.error("prices:", e.message)).finally(() => (this.loading = null));
    }
    // Only wait when there is nothing recent to show.
    if (this.loading && !(this.saved && now - this.saved.at < TOO_OLD)) await this.loading;
    if (!this.saved || Date.now() - this.saved.at > TOO_OLD) {
      return Response.json({ coins: [] }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return Response.json(this.saved, { headers: { "Cache-Control": "public, max-age=60" } });
  }

  async load() {
    const headers = { Accept: "application/json", "User-Agent": "BullOrBear/1.0" };
    if (this.env.COINGECKO_KEY) headers["x-cg-demo-api-key"] = this.env.COINGECKO_KEY;
    const res = await fetch(this.env.PRICE_URL || URL_, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("CoinGecko answered " + res.status);
    const coins = (await res.json())
      .filter((c) => typeof c.current_price === "number" && !tracksSomething(c.symbol.toLowerCase()))
      .slice(0, SHOW)
      .map((c) => ({ symbol: c.symbol.toUpperCase(), name: c.name, price: c.current_price, change: c.price_change_percentage_24h ?? null }));
    if (!coins.length) throw new Error("CoinGecko sent no coins");
    this.saved = { at: Date.now(), coins };
    await this.storage.put("prices", this.saved);
  }
}
