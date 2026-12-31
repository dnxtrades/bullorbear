# BullOrBear

Anonymous one-on-one chat about crypto and stocks. Say whether you're bullish or bearish, and it looks for someone who disagrees.

**[Try it: bullorbear.pages.dev](https://bullorbear.pages.dev)**

![A chat between a bull and a bear](docs/chat.png)

- No accounts, and messages aren't saved
- Every chat opens with a question
- Stops links, contact details and wallet addresses, the usual start of a scam
- Masks strong swearing, blocks abuse, and bans threats and slurs until the owner lifts the ban
- Privately shows helplines to anyone who may be in crisis
- Live prices for the ten largest coins, light and dark mode, works on phones

## How it works

The site runs on Cloudflare Pages. Live connections go to one Durable Object, which pairs people and passes messages between them.

| Where | What |
|---|---|
| `public/` | Pages, styles and browser code |
| `functions/` | Passes requests to the matchmaker |
| `worker/src/index.js` | Matching, reports, bans and the admin page |
| `worker/src/filter.js` | Links, contacts and wallet addresses |
| `worker/src/language.js` | Swearing and abuse (contains the words) |
| `worker/src/network.js` | Treats devices on one network as one |
| `worker/src/prompts.js` | Opening questions |
| `worker/src/prices.js` | Prices from CoinGecko |

## Run it on your computer

You need Node 22 or newer.

    npm install
    npm run dev        # http://localhost:8788, open it in two windows
    npm test           # in a second terminal
    npm run load       # a simulated crowd, also while dev is running

## Put your own copy online

Import the repo into Cloudflare twice, in this order. Each push to `main` then updates both.

1. **Workers**: name `bullorbear-lobby`, root directory `/worker`, deploy command `npx wrangler deploy`
2. **Pages**: build output directory `public`, no build command

Then add these to `bullorbear-lobby`, as type **Secret**:

- `COINGECKO_KEY`: a free Demo key from [CoinGecko](https://www.coingecko.com/en/api/pricing). Without it, prices often don't load.
- `ADMIN_PASSWORD`: 12 characters or more. Turns on `/admin`, where you can find a ban by its ID and lift it. **Without it, nobody can lift bans.**

Change the site address in `public/index.html`, and the contact and rules in `public/rules.html`.

To deploy from a terminal instead: `npx wrangler login`, `npm run deploy:worker`, `npm run setup` (once), `npm run deploy:site`.

## Limits

- One matchmaker serves everyone. It handled 1,000 simulated people on a laptop-sized machine; much larger crowds need it split up.
- The language filter is English only and will miss things, so reports matter.
- Bans apply to a browser, through a cookie. Without cookies they fall back to the network, and a network with five bans in a day is paused.

## Contributing

Bug reports and pull requests are welcome. Good places to start are filters for other languages, new opening questions and accessibility. Please add a test when you change a filter, and run `npm test` first.

## License

MIT, see [LICENSE](LICENSE). The Geist font has its own license, in `public/geist-license.txt`.
