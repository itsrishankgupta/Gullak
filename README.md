# Gullak

Put your crypto tax aside the moment you make it.

[![Watch the 2 minute Gullak demo](docs/video.png)](https://youtu.be/yN6QU4lslQo)

**[Watch the demo video, 2 min](https://youtu.be/yN6QU4lslQo)**

Gullak is an Android app for people who trade from a Solana wallet on their phone. When you sell a coin at a profit, it works out the tax for your country from CoinGecko's price at the moment of the trade, and one tap locks that amount in USDC until tax day. Only your wallet can open the jar. A gullak is the clay money pot most Indian kids save coins in.

## Get the app

- **Demo build, for judges: install now.** [Gullak 1.0.4 APK](https://github.com/itsrishankgupta/Gullak/releases/latest). Opens on devnet with a test faucet and a 2-minute test unlock, so you can try every flow with no real money. It can switch to mainnet in Settings.
- **Solana dApp Store build: in review.** Submitted on 15 Dec 2026; Solana Mobile's review usually takes 3 to 4 business days. This build opens on mainnet and has no short demo unlock. Proof on Solana: the [App NFT](https://solscan.io/token/AExACjVoMYXuUPbJrmA1n3T1Jv6vDQ97j2TpaBitHdyf) and the [submission for review](https://solscan.io/tx/2hkYVFQ87gX7KSwznpxQCKn6jSzwh22FRevdzgGZ8tM2prcsXNgnDGQMoin3rxYxZv4WPwSzsF4QFdgNwCzAcAy). The store link replaces this line once it's approved.
- Website, privacy and terms: https://gullak-proxy.vercel.app

Built for the Long Tail hackathon (CoinGecko API x Superteam), Seeker Mobile Apps track. Everything here was written from 1 Dec 2026, starting from the official Solana Mobile template (`npx solana-mobile create`, Expo Kit).

## Judges: 2 minutes, no SOL needed

1. Install the APK. Pick a country (your phone's country is picked for you) and tap **Try a sample wallet**. It is a real public wallet, labelled Sample.
2. Home shows what to set aside for that country's current tax year. With India picked, on 15 Dec 2026 it showed ₹14,888 on ₹47,719 of gains, even though the wallet lost ₹74,015 on other coins. Tap any sale to see the price, cost, gain and rate behind it.
3. Open **Jars**, tap **Connect wallet** (Fake Wallet or Phantom on devnet), then **Get test funds**. Our server sends 0.02 test SOL and 50 test USDC.
4. **New jar**, 5 USDC, unlock **In 2 minutes (test)**, Lock. Your wallet signs, the jar shows up, and the lock is on Solscan.
5. After 2 minutes tap **Take back**. Make another jar and tap **Break early** to see the other path.

This APK also offers **In 2 minutes (demo)** on mainnet, which is how the video shows the same flow with real USDC. The dApp Store build keeps short unlocks on devnet only.
6. Settings has **Check for new sales now** (the notification Gullak sends after a sale) and the Seeker check (Sign in with Solana, then a Genesis Token check on our server).

## Why I built it

I'm in India. Here a crypto gain is taxed 31.2% on every winning sale, a loss on one coin can't cut the tax on another, and the government told Parliament that over 44,000 tax notices went out to people who traded crypto but didn't disclose their profits ([Business Today, 10 Dec 2025](https://www.businesstoday.in/personal-finance/tax/story/crypto-traders-under-scrutiny-44000-tax-notices-issued-for-non-disclosure-of-gains-govt-says-506077-2025-12-10)). It's easy to find out what you owe only at filing time, after the money is spent.

Seeker owners have the same problem with fewer forms: a self-custody wallet gets no tax statement from a DEX, and in the US the SKR airdrop counts as income at its value on the day it landed. The sample wallet got 10,000 SKR worth $216.82 on 17 Feb 2026. On 15 Dec 2026 the same SKR was worth about $84, but the income is still $216.82.

So Gullak does one thing: it notices the sale, says how much to put aside, and lets you lock it with one signature so it's still there on tax day.

## What it does

- Reads every swap in the wallet with CoinGecko's price for both coins at the moment of the trade, and turns it into your currency at that day's rate.
- Works out cost first in, first out or by average cost, depending on the country. If the buy is older than the history it can read, it uses CoinGecko's average buy price for that wallet. If a coin came in with no buy at all, it says "cost unknown" and leaves the sale out instead of guessing.
- Applies the country's rules: US short and long term with netting, India 31.2% per winning sale with no set-off and 1% TDS shown apart, UK £3,000 allowance, Germany's 1-year exemption and €1,000 limit, Canada's 50% inclusion, Australia's 12-month discount, Japan's income bands. South Korea (until 2029), Hong Kong, Singapore and the UAE get a plain "no tax for investors" line and a savings jar instead. Every rule links to the tax office page it comes from.
- Locks USDC in a Jupiter Lock escrow until your next tax payment date (from mid Dec 2026 that's 15 Jan 2027 in the US, 15 Mar 2027 in India, 31 Jan 2028 in the UK), with breaking early allowed or not.
- Values SKR airdrops and unstakes on the day they landed.
- Sends a notification after a sale ("You made $412 on BONK. Put $124 in your Tax jar?") and reminders before tax dates.

## How Coingecko API is used

The app never calls CoinGecko directly. It calls a small server (`server/`, on Vercel) that holds the key.

| What Gullak needs | Endpoint | Notes |
| --- | --- | --- |
| Every swap, with both coins' USD price at the trade | `GET /onchain/networks/solana/wallets/{a}/trades` | 30-day windows in UNIX seconds back to Oct 2025, cursor paging, capped at 60 pages for busy wallets |
| Cost when the buy is older than the history | `GET /onchain/wallets/{a}/pnl?networks=solana` | `average_buy_price_usd`, only when `total_buy_count > 0`, never 0 |
| What the wallet holds | `GET /onchain/wallets/{a}/balances?networks=solana` | |
| SKR airdrop claims, unstakes, other tokens received | `GET /onchain/networks/solana/wallets/{a}/transfers` | tier-sized SKR from the airdrop distributors, unstakes from the staking vault |
| SKR price on the day it landed | `GET /coins/seeker/market_chart/range` | hourly points |
| Price of other received tokens at that hour | `GET /onchain/networks/solana/tokens/{mint}/ohlcv/hour` | |
| Your currency on each day | `GET /coins/usd-coin/market_chart/range?vs_currency={cur}` and `/simple/price` | 11 currencies |
| Names and logos | `GET /onchain/networks/solana/tokens/multi/{mints}` | |

A first load of a normal wallet is about 35 CoinGecko calls. Results are cached for 2 minutes, pulling down to refresh asks for a fresh copy, and switching currency costs 2 calls.

Coingecko is credited next to the numbers in the app and on the website as "Powered by Coingecko API".

## How Solana Mobile is used

Connecting and signing go through Mobile Wallet Adapter with `@wallet-ui/react-native-kit`, so it's Seed Vault on a Seeker and Phantom or Fake Wallet elsewhere. Every jar action is a real transaction your wallet signs.

The jar is a Jupiter Lock escrow (`LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn`, audited by OtterSec and Sec3). Gullak creates it with you as both sender and recipient, the whole amount unlocking at one date, and cancel mode "creator only" for breaking early. Gullak never holds money and has no program of its own to trust.

The Seeker check is Sign in with Solana plus the Seeker Genesis Token, following Solana Mobile's guide for it. The server issues the whole sign-in message with a one-time nonce, checks the signature against the address it is about to read, then reads that address on mainnet with `@solana-mobile/skr-genesis-token`. The phone never decides it. The `.skr` name comes from `@solana-mobile/skr-domain`.

For judges there's devnet: a Test USDC mint (`BPCpkG6NEb5gBoLM4Lh8GGoXLBo5P43TVEpBFEgEX7eJ`) and a faucet route that sends a little test SOL and USDC, once per wallet every few hours.

## Proof it works

On mainnet, by simulating the app's own transactions against the live Jupiter Lock program (nothing sent, `scripts/jar-sim.ts`), from a public wallet holding 5.16 USDC:

| Test | Result |
| --- | --- |
| Lock 1 USDC to yourself | ok: wallet 5.16 → 4.16, jar 1 |
| Lock, then break early | ok: all back, jar closed |
| Lock, then a stranger tries to break it | refused by the program (error 6005) |
| Lock with the unlock date passed, then take back | ok: all back |
| Break early when breaking is not allowed | refused |

On mainnet with real USDC, from the app on my phone (15 Dec 2026, recorded in the demo video):

- Locked 0.30 USDC in a Tax jar with **In 2 minutes (demo)**, waited, and took it back.
- Locked 0.25 USDC in a Savings jar for 3 months with breaking allowed, then broke it early.
- Phantom showed −0.001846 SOL for each lock and +0.001846 SOL back on each close, so a jar costs only the network fee (0.00001 SOL). All the USDC came back.

On devnet, with the app's code (`scripts/devnet-jar-run.ts`, 15 Dec 2026):

- lock 5 USDC for an hour: [5nGamVZg...](https://solscan.io/tx/5nGamVZg1LghEDQZsuGGCReQ8TEL7hyYCSF8dRiGeFkb8zvk1pSLKFY8QSR8jNvUdnbBBw38NWAU3wWRWfqBJQGU?cluster=devnet)
- break early: [3qHoEjZc...](https://solscan.io/tx/3qHoEjZcPKLGuCkDzSKAwF3zUDe3Bg2TwZCDmN1MvtPBrRFraQhjVt2V3Rjp5ujdnmQbYomhoWsUAf7uDp6rf9Xx?cluster=devnet)
- lock 3 USDC for 2 minutes: [5Maw32Fz...](https://solscan.io/tx/5Maw32Fz1s47TXq9rUmZ6QSpVF3sdg53Rvw5nvi3ZVEkMu5UV7Xst7xpjSpQfqmbmz8xRMEHV7Yz57QsWxgTjELS?cluster=devnet)
- take back after the unlock: [4n33EaxR...](https://solscan.io/tx/4n33EaxR7z3Q6JQpnrBzS3YZAeghXWEjgwyA3krMWefTgSwZgZtpHB3c1rfSYLEceEX4q5hFQyJonCGpNFofAwkr?cluster=devnet)

## Screenshots

Taken from the demo recording on a Motorola Edge 60 Pro, 15 Dec 2026.

<p>
<img src="docs/1-home.png" width="200" alt="Home with the sample wallet in India: 14,888 rupees to set aside">
<img src="docs/2-sale.png" width="200" alt="One sale: sold for, cost, gain, 31.2 percent, set aside">
<img src="docs/3-jars.png" width="200" alt="Two jars on mainnet: a Tax jar and a Savings jar">
<img src="docs/4-skr.png" width="200" alt="SKR airdrop valued on the day it landed">
</p>

## Run it yourself

You need Node 22 or newer.

```bash
npm install
cp .env.example .env          # add your CoinGecko API key (Analyst plan for the wallet endpoints)
node --env-file-if-exists=.env server/dev.ts   # the server on :8787
npm test                      # tax engine, lots, jar instructions, server
```

The app needs a development build (Mobile Wallet Adapter doesn't work in Expo Go). Set `EXPO_PUBLIC_PROXY_URL` to your server and build with `eas build -p android --profile preview`, or `npx expo run:android` with the Android SDK installed.

`scripts/view-check.ts` prints what Home would show for a saved wallet response in each country. `scripts/build-proxy.sh` bundles the server for Vercel.

## Limits

- Estimates to help you put money aside, not tax advice. Rules change, and your own situation matters.
- Gullak only sees the wallet you choose: not exchange trades, not plain SOL transfers between wallets, and not swap fees (leaving fees out makes the estimate a little higher).
- Wallet history from CoinGecko reaches back to about October 2025. Older buys use the average buy price, or show as unknown.
- India has no rule yet for airdrops or staking, so Gullak shows their value and doesn't set tax aside for them. Japan, Canada and Australia airdrop rules are also unclear, so Gullak sets them aside to be safe and says so.
- The wallet endpoints need CoinGecko's Analyst plan.
- Jar names are stored on the phone. The chain only knows the amount and the date.

[Powered by Coingecko API](https://www.coingecko.com/en/api/?utm_source=gullak&utm_medium=referral)
