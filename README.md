# BullOrBear

Anonymous one-on-one chat about crypto and stocks. Bulls get paired with bears first.

## Put it online

You need Node 22 or newer and a Cloudflare account.

    npm install
    npx wrangler login
    npm run deploy:worker     # the matchmaker, always first
    npm run setup             # creates the Pages project, once
    npm run deploy:site

After that, `npm run deploy` updates both. If the name `bullorbear` is taken, Cloudflare
gives you a slightly different pages.dev address.

### Prices

The price strip works without a key, but CoinGecko limits keyless use heavily. Before
launch, get a free Demo key at https://www.coingecko.com/en/api/pricing and add it:

    npx wrangler secret put COINGECKO_KEY -c worker/wrangler.toml

If prices can't be loaded, the strip hides and the chat carries on. Dollar-pegged and
wrapped coins are left out; change that in `worker/src/prices.js`. Read CoinGecko's terms
before you make money from the site: the free plan is limited and requires the credit link.

### Good to know

Dragging the folder into the dashboard won't work, because the site has server code.
If you connect a Git repo to Pages, it deploys the site only; run
`npm run deploy:worker` yourself when you change anything in `worker/`.

## Run it on your computer

    npm run dev               # http://localhost:8788, open it in two windows
    npm test                  # in a second terminal

## Where things are

- `public/`: the pages, styles and browser code
- `functions/ws.js`: passes live connections to the matchmaker
- `worker/src/index.js`: matching, reports and blocks (limits are at the top)
- `worker/src/filter.js`: what can't be sent
- `worker/src/language.js`: swearing, abuse and what gets someone banned (contains the words)
- `worker/src/prices.js`: the top 10 prices, refreshed every 5 minutes
- `worker/src/prompts.js`: the opening questions

## Before you share it

- Put your name or company and a contact email in `public/rules.html`.
- Have someone check the rules and privacy text for the countries you serve.

## Limits

- Everyone shares one matchmaker. That suits a launch; a very large crowd would need it split, for example by topic.
- Blocks work by IP address, so a VPN gets around them, and people sharing a network share a block.
- The word filter is English only and will miss things. There is no moderator screen.

## License

MIT, see `LICENSE`. The Geist font has its own license, in `public/geist-license.txt`.
