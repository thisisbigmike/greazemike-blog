---
title: Pay with any token, get paid in exact USDC: the stack behind Rachma
description: How I turned a Solana Seeker into a till that takes any token and pays out exact USDC, using Solana Pay, NFC tap, Jupiter exact-output swaps and CoinGecko's onchain pool data. With the code, live data, and everything that broke.
date: 2026-12-18
slug: rachma-pay-with-any-token
cover: /images/rachma/cover.png
og: /images/rachma/og.png
product: rachma
tags: payments, solana-pay, nfc, jupiter, coingecko, onchain-data, android
featured: true
---

In Chainalysis's [2024 Global Crypto Adoption Index](https://www.chainalysis.com/blog/2024-global-crypto-adoption-index/), the three countries at the top were India, Nigeria and Indonesia. The places where crypto is used most aren't the ones with the most money; they're the ones where local money is hardest to hold on to.

And yet from Lagos to Jakarta to Mexico City, almost nobody pays for lunch with crypto.

The chain isn't the problem. Solana settles in under a second for a fraction of a cent. The problem is everything a person has to do around it. The shop wants naira, rupiah or pesos. The customer holds SOL, BONK, JUP, or whatever they bought last month. So somebody works out a rate in their head, the customer swaps, copies an address, sends, and then both of them stand at the counter refreshing an explorer and arguing about whether the rate was fair.

Picture Diego, a developer from Mexico City, landing in Lagos for a conference. His card is declined at the first shop he tries, the airport exchange desk wants a fifth of his money, and he hasn't had time to find naira. At lunch he stops at a Mama Put near the tech hubs in Yaba. He has $200 of SOL and USDC on his phone. She has rice, stew, and a phone of her own. Between them are two currencies that can't meet, pesos and naira, and one that already could. He pays with naira bought at the airport's rate, or he walks away hungry.

Now turn the map. A founder from Nairobi in Jakarta. A freelancer from Lagos in Mexico City. A student from São Paulo in Johannesburg. A nurse from Manila home for the holidays with her salary in stablecoins. Every time, the visitor holds crypto and the shop wants local money. **Crypto is the one currency both sides of the counter can already reach, and still it doesn't get used.**

Mama Put doesn't need crypto. She needs to know, the moment Diego walks away, that she got *exactly* ₦5,000. Diego doesn't need naira or a new wallet. He needs to spend what he already holds, at a fair rate, without asking anyone where to change money. Between them stand three enemies: **a rate nobody trusts**, **the swap, copy, send and wait routine**, and **tokens that look like money but can't actually be spent**.

I've spent the last year building payment tools for Nigerians: off-ramps, escrow, things that move dollars around. Every one of them ran into the same wall, and it isn't a Nigerian wall. **Crypto is easy to hold and awkward to spend, everywhere.**

So for the CoinGecko × Superteam Long Tail hackathon I built **Rachma**, an Android app for the Solana Seeker. The merchant charges in their own money. The customer pays with any token they hold, by scanning a QR code or tapping phones. The merchant always receives the *exact* USDC they asked for, and their phone chimes about a second after Solana confirms it.

**Why Rachma exists:** Rachma believes crypto only matters once you can spend it at the counter, and so it's on a mission to make any token as easy to accept as cash, for any shop in any country and any customer from anywhere, by settling every payment in exact USDC at the local market rate.

This post is the full stack behind it: every choice, the alternative I turned down, the code that does the work, live onchain data, and everything that broke. If you're building payments, a wallet, or anything that touches long-tail tokens, it should save you a week.

<video src="/media/rachma-demo.mp4" controls playsinline preload="metadata" poster="/images/rachma/video-poster.jpg"></video>

If this post has one word, it's **exact**: exact USDC for the merchant, exact output from the swap, and exact pool data before anyone pays.

> **TL;DR**
> - **Pay with any token, settle in exact USDC.** Jupiter's exact-output swaps send the merchant's precise amount straight to their USDC account, in one transaction the customer signs once.
> - **Price is the wrong number; liquidity is the right one.** For long-tail tokens, CoinGecko's onchain pool data is what protects the person paying.
> - **Standards beat cleverness.** Solana Pay's reference key detects payments with no database, and any wallet can pay a Rachma code.
> - **Don't poll for money.** A websocket subscription on the reference key turns "is it there yet?" into a chime about a second after confirmation.
> - **Try it:** [APK](https://github.com/thisisbigmike/rachma-mobile/releases/latest) · [code](https://github.com/thisisbigmike/rachma-mobile)

**In this post:** [who this is for](#who-this-is-for) · [the architecture](#the-architecture) · [the decisions](#every-decision-and-what-i-turned-down) · [Solana Pay](#1-solana-pay-for-the-charge) · [NFC](#2-nfc-tap-with-host-card-emulation) · [Jupiter](#3-jupiter-exact-output-swaps) · [CoinGecko onchain data](#4-coingecko-i-came-for-prices-and-stayed-for-liquidity) · [local rates](#5-local-money-at-the-real-rate) · [instant alerts](#6-hearing-the-payment-in-about-a-second) · [what broke](#what-broke-so-it-doesnt-break-for-you) · [limits](#what-it-doesnt-do-yet) · [advice](#what-id-tell-someone-building-something-similar)

## Who this is for

If you're building a crypto payment product, you've probably hit at least one of these:

- **The merchant gets short-changed.** You swap "about $3 worth" of a token, the price moves, and the merchant receives $2.94. Now someone has to chase six cents.
- **The token is a trap.** The customer's memecoin shows a nice price, but its pool holds $3,000. Selling $50 of it moves the price 10%, and nobody notices until it's done.
- **"Did they pay?" needs a backend.** You end up storing every invoice in a database just to match incoming transfers to orders.
- **Waiting feels broken.** Polling every few seconds works on paper. Standing at a counter, it feels like the app froze.
- **The exchange rate is fiction.** The official rate and the rate people actually get are different numbers, and the merchant eats the difference.

Rachma is my answer to each of those. Here's how.

## The payment, end to end

1. **Charge.** The merchant picks a currency (12 of them, naira to Mexican peso) and types the price. The server converts it at the local market's sell rate for one USDC and rounds *up* to the micro-USDC, so the merchant is never a fraction short.
2. **Show.** The phone shows a QR code and, at the same time, turns itself into an NFC tag. The customer can scan it or tap their phone to it.
3. **Choose.** The customer's phone lists every token they hold that can cover the charge, each with its exact cost and how deep its market is.
4. **Pay.** They pick one and sign once. The swap and the payment are one transaction.
5. **Paid.** The merchant's phone hears the transaction land, plays a "Payment received" chime, and books it in a ledger with a receipt.

No funds ever pass through my server. It quotes, builds and checks transactions; the customer's wallet signs and sends them.

![The charge screen: ₦5,000 shown as a QR code, while the phone also acts as an NFC tag](/images/rachma/charge.jpg)

## The architecture

![How a Rachma payment flows between the two phones, the Rachma API, Jupiter, CoinGecko and Solana](/images/rachma/architecture.svg)

Three things to notice:

- **The API never holds money or keys.** It reads (CoinGecko, Jupiter, Solana) and builds; the customer's wallet signs.
- **CoinGecko is on the customer's side of the flow.** Its job is to protect the person paying from a bad token, not just to show a price.
- **The merchant's phone talks to Solana directly** for the moment of payment, so the chime doesn't wait on my server.

## Every decision, and what I turned down

| Layer | I chose | Instead of | Why |
| --- | --- | --- | --- |
| Payment request | Solana Pay transfer request | My own QR format | Any wallet can pay it, and the reference key finds the payment without a database |
| Tap to pay | NFC host card emulation | QR only | A tap is faster than a camera at a busy counter, and the phone needs no extra hardware |
| Pay with any token | Jupiter **ExactOut** | ExactIn ("sell this much") | The merchant's amount is the one number that can't move |
| Market safety | CoinGecko onchain pool data | Price alone | Price says what a token is worth; liquidity says whether you can actually spend it |
| Detecting payment | `logsSubscribe` websocket, plus polling as backup | Polling only | About a second instead of up to three |
| Exchange rate | Local market sell rate | The official rate | It's what the merchant actually gets when they cash out |
| Signing | Mobile Wallet Adapter / Seeker Connect | Keys in the app | The wallet keeps the keys; Rachma never sees them |

## 1. Solana Pay for the charge

A Rachma charge is a plain [Solana Pay](https://docs.solanapay.com) transfer request:

```text
solana:<merchant>?amount=3.323916
  &spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
  &reference=<random public key>
  &label=Mama%20Put
  &message=%E2%82%A65%2C000
```

I could have invented my own format. I'm glad I didn't, for two reasons.

**Any wallet can pay it.** A customer without Rachma can scan the same code with any Solana Pay wallet and the merchant still gets paid.

**The reference key answers "did they pay?" without a database.** It's a throwaway public key that ends up in the payment transaction's account list. The merchant's phone just asks Solana for transactions that mention it. My server never stores a charge.

## 2. NFC tap, with host card emulation

The QR code is the fallback; the tap is the part people smile at. While a charge is on screen, the merchant's phone emulates an NFC Forum Type 4 tag whose NDEF record is the Solana Pay link. Another phone, a POS terminal or any NFC reader can tap it, and the customer's phone opens the payment straight away.

Card emulation also means the merchant needs nothing but the phone. No stickers, no card reader, no extra hardware to lose.

The card-emulation library I used hadn't been updated since the old Android build system: it pulled from `jcenter`, had no `namespace`, and set a `package` in its manifest. None of that builds with current Gradle. A small patch fixed all three. If you go down the HCE path, budget your time for the build, not the NFC.

## 3. Jupiter exact-output swaps

This was the most important decision in the app.

A normal swap says *"sell exactly 120,000 BONK and give me whatever USDC that's worth"*. For a payment, that's backwards. The merchant charged 3.323916 USDC, so that's the fixed number. What I need is *"deliver exactly 3.323916 USDC to this account and take whatever BONK it costs"*.

Jupiter's `ExactOut` mode does exactly that:

```ts
const quoteExactUsdc = (inputMint: string, usdcRaw: bigint) =>
  jupiter<JupiterQuote>(`/quote?${new URLSearchParams({
    inputMint,
    outputMint: USDC_MINT,
    amount: usdcRaw.toString(), // the merchant's amount, in micro-USDC
    swapMode: 'ExactOut',
    slippageBps: '100',         // 1%, paid by the customer, never the merchant
  })}`)
```

Slippage in ExactOut works in the right direction for payments: the price can move up to 1% on the *customer's* side, but the merchant still receives exactly what they charged.

Then I build one versioned transaction. The trick is `destinationTokenAccount`: Jupiter sends the swap's output straight into the *merchant's* USDC account, so there's no second transfer.

```ts
const instructions = [createAtaIdempotent(payer, merchantAta, merchant, USDC_MINT)]

const swap = await jupiter('/swap-instructions', {
  method: 'POST',
  body: JSON.stringify({
    quoteResponse: quote,
    userPublicKey: payer,
    destinationTokenAccount: merchantAta, // output lands with the merchant
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true,
    prioritizationFeeLamports: 'auto',
  }),
})
instructions.unshift(...swap.computeBudgetInstructions.map(fromJupiter))
instructions.push(...swap.setupInstructions.map(fromJupiter), fromJupiter(swap.swapInstruction))
instructions.push(memoInstruction(`rachma:pay:${reference}`))
```

Three details that mattered:

- **Create the merchant's USDC account idempotently.** A brand-new merchant may not have one yet. The idempotent instruction costs nothing if it already exists.
- **Compress with address lookup tables.** Jupiter routes can touch a lot of accounts. Without its lookup tables the transaction is too big to send.
- **Simulate before asking for a signature.** This one is about trust.

```ts
const sim = await rpc('simulateTransaction', [wire, {
  encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed',
}])
if (sim.value.err) {
  const logs = (sim.value.logs ?? []).join(' ')
  if (/insufficient|0x1\b/i.test(logs)) throw new PayError('Your wallet doesn’t have enough of this token, plus a little SOL for the fee.', 422)
  if (/Account is frozen/i.test(logs)) throw new PayError('This USDC account is frozen, so it can’t receive or send USDC.', 422)
  if (/slippage|0x1771/i.test(logs)) throw new PayError('The price moved. Try again.', 409)
  throw new PayError('This payment would fail on Solana. Try another token.', 422)
}
```

A customer standing at a counter will forgive "the price moved, try again". They won't forgive signing something that fails and still costs them a fee.

## 4. CoinGecko: I came for prices and stayed for liquidity

I expected to use CoinGecko for prices. I ended up leaning on it more for **liquidity**, and that's the contrarian lesson of this whole build: **for long-tail tokens, price is the wrong number.**

When someone pays with a memecoin, the danger isn't the price, it's the pool. If a token has $3,000 of liquidity and you sell $50 of it, the price impact eats you, and on a payment screen that's a customer overpaying without realising it. So every payment option shows its pool depth, and the app warns about anything shallow.

### One call for a whole wallet

The workhorse is `/onchain/networks/solana/tokens/multi/{addresses}` with `include=top_pools`. One call, for up to 30 tokens, returns each token's price and total liquidity, plus its top pool's price change, volume and buyer and seller counts:

```ts
const body = await cg(`/onchain/networks/solana/tokens/multi/${batch.join(',')}`, { include: 'top_pools' })
const pools = new Map((body.included ?? []).map((p) => [p.id, p.attributes]))

for (const t of body.data ?? []) {
  const a = t.attributes
  const pool = pools.get(t.relationships?.top_pools?.data?.[0]?.id ?? '')
  out.push({
    mint: a.address,
    priceUsd: num(a.price_usd),
    liquidityUsd: num(a.total_reserve_in_usd),
    change24h: num(pool?.price_change_percentage?.h24),
    volume24h: num(pool?.volume_usd?.h24),
    buyers1h: num(pool?.transactions?.h1?.buyers),
    sellers1h: num(pool?.transactions?.h1?.sellers),
  })
}
```

That single call powers the payment options, the home balance, all four home-screen widgets and the price alerts. On a phone, fewer round trips is the whole game.

### What the data actually says

Here's what that call returned for two of Solana's best-known memecoins while I was writing this, on 18 December 2026:

| | BONK | WIF |
| --- | --- | --- |
| Liquidity across all pools (`total_reserve_in_usd`) | $1,258,043 | $2,297,215 |
| Liquidity in the top pool alone | $202,306 | $3,202,331 |
| 24-hour volume in the top pool | $1,404,316 | $353,079 |
| Distinct buyers / sellers in the top pool, last hour | 84 / 96 | 4 / 6 |

Three things in that table changed how I built Rachma:

**The top pool can be a small slice.** BONK's top pool held about a sixth of its total liquidity. If you size a payment against the top pool alone, you'll warn people about a token that's actually fine to spend. Rachma uses the total for depth, and lets Jupiter's quote, which routes across every pool, give the real price impact.

**Deep isn't the same as active.** WIF's top pool held $3.2 million, but only ten distinct wallets traded in it that hour. Liquidity tells you whether a payment *can* go through cleanly; activity tells you whether the price you're looking at is *fresh*. Rachma checks the first for payments and shows both in price alerts.

**Parse before you do maths.** `total_reserve_in_usd` arrives as a string with well over a hundred digits of precision. JavaScript's `Number()` handles it, but compare it as a string and you'll get nonsense.

### The warning itself

The rule is deliberately simple, so a customer can understand it in a glance:

```ts
export function liquidityWarning(usdcNeeded: number, liquidityUsd: number | null, impactPct: number) {
  if (impactPct >= 2) return `Paying with this moves its price about ${impactPct.toFixed(1)}%.`
  if (liquidityUsd === null) return 'CoinGecko has no pool data for this token.'
  if (liquidityUsd < 20_000) return `Thin market: only $${Math.round(liquidityUsd).toLocaleString('en-US')} in its pools.`
  if (usdcNeeded > liquidityUsd * 0.01) return 'This payment is large next to the token’s pools.'
  return null
}
```

Why these numbers? **2% impact** is roughly where a customer would notice they overpaid on a small purchase. **$20,000** is my line for "a few sellers could empty this", where a token stops being money and starts being a bet. **1% of liquidity** is where a single payment starts to be large compared to the pool. They're judgement calls, not science, and they're one place in the code if you want to tune them.

Options with a warning sink to the bottom; the rest are sorted by price impact. The customer still chooses, but the safe choice is the first one they see.

![A scanned ₦500 charge: the exact USDC and the merchant. My test wallet was nearly empty, so no token could cover it; with real balances each token is listed with its cost and pool depth.](/images/rachma/pay.jpg)

### Try it yourself

You can see the same data in thirty seconds with a free CoinGecko Demo API key:

```bash
curl -s "https://api.coingecko.com/api/v3/onchain/networks/solana/tokens/multi/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263?include=top_pools" \
  -H "x-cg-demo-api-key: YOUR_KEY" | jq '.data[0].attributes | {symbol, price_usd, total_reserve_in_usd}'
```

### The rest of the CoinGecko calls

| Endpoint | What it does in Rachma |
| --- | --- |
| `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | Prices, liquidity and activity for a whole wallet in one call |
| `/onchain/search/pools` | Find any Solana token by name or address for price alerts |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Alert when one wallet starts holding too much of a token |
| `/simple/price`, `/simple/token_price/solana` | Fallbacks, especially for stablecoins and exchange rates |

### Two more lessons from the data

**Search returns lookalikes.** Search "Bonk" and you'll get a dozen tokens called Bonk. The real one has deep pools; the copies almost never do. Ranking search results by liquidity puts the real token first:

```ts
return tokens.sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
```

It's not a guarantee, but it's a far better default than relevance for anything a user might send money to.

**Have a fallback for the token that matters most.** USDC sometimes came back from the onchain endpoint without a price, which made balances show "no price" for the one token that should never have that problem. Falling back to `/simple/token_price/solana` fixed it.

![Price alerts on any Solana token, ranked by liquidity so lookalikes sink](/images/rachma/alerts.jpg)

## 5. Local money at the real rate

In Nigeria, and in a lot of the world's fastest-growing crypto markets, the official rate and the rate people actually get are different numbers. A merchant who charges at the official rate loses money every time they cash out.

So Rachma prices a charge at the local market's *sell* rate for USDC, in 12 currencies (naira, shillings, cedis, rand, rupees, reais, Philippine and Mexican pesos, rupiah, euros, pounds and dollars): the median of what buyers are offering right now, which is what the merchant actually gets when they sell. It's cached for two minutes, and CoinGecko's exchange rates are the fallback for every currency. The home screen shows both sides of that market, buy and sell, so a merchant can see the spread for themselves.

## 6. Hearing the payment in about a second

My first version polled the server every 3 seconds. It worked, but standing at a counter, 3 seconds feels long, and polling never feels instant.

Now, while a charge is on screen, the merchant's phone opens a websocket to Solana and subscribes to transactions that mention the charge's reference key:

```ts
socket.onopen = () => socket.send(JSON.stringify({
  jsonrpc: '2.0', id: 1, method: 'logsSubscribe',
  params: [{ mentions: [reference] }, { commitment: 'confirmed' }],
}))
socket.onmessage = (event) => {
  const msg = JSON.parse(String(event.data))
  const value = msg.params?.result?.value
  if (msg.method === 'logsNotification' && value?.signature && !value.err) onSeen(value.signature)
}
```

When it fires, the app asks the server to confirm the payment really went to this merchant's USDC account with the right memo, then plays the chime. On my phone the chime plays about a second after confirmation; the notification itself posts in under half a second. Polling every 2 seconds stays on as a backup, and if the merchant leaves the screen, a background task checks open charges and still sends the notification.

## 7. Sign-in and signing on the Seeker

Sign-in is one Sign-in with Solana message through Seeker Connect: no password, no email, no funds moved. Payments go through Mobile Wallet Adapter's `signAndSendTransactions`, so the keys never leave the wallet.

![The Rachma home screen: balance in dollars and naira, quick actions, Charge and Pay](/images/rachma/home.jpg)

## What broke, so it doesn't break for you

**The home-screen widget was invisible.** Android said it was placed, but it never drew anything. It took a while to find: the app has the React Compiler turned on, and it had rewritten my widget components to use React's memo cache, which is a hook. The widget library calls those components as plain functions outside React, so every draw threw, and the error was swallowed. The fix is one line at the top of each widget file:

```ts
'use no memo'
```

If you use `react-native-android-widget` with the React Compiler, check this first.

**The notification sound wouldn't change.** On Android, a notification channel's sound is fixed the moment the channel is created. Updating the sound in code does nothing. You have to create a channel with a new id and delete the old one.

**Payments were silent with the app open.** My in-app notification handler said "never play a sound". Reasonable for most alerts, wrong for "you just got paid". Payments and price alerts now ring; everything else stays quiet.

**Every alert arrived twice.** The app runs a check when it opens, and the background task can start one at the same moment. Both read the alert list before either saved "already sent". The fix was to let concurrent callers share one run:

```ts
let running: Promise<void> | null = null

export function checkOnce(): Promise<void> {
  running ??= runCheck().finally(() => { running = null })
  return running
}
```

**The app lock fought the wallet.** I added a fingerprint lock for when you come back to the app. But signing a payment opens the wallet app, and that counts as leaving. The customer would come back from signing to a lock screen. Now the trips that are on purpose (the wallet, permission prompts, the share sheet) are marked, and only those don't lock.

## What it doesn't do yet

Being honest about the edges is part of building something people can rely on:

- **The APK is signed with a development key.** It's for testing until it goes through the Solana dApp Store.
- **The customer needs a little SOL** for the network fee, even when paying with another token.
- **The live payment signal uses a public RPC websocket.** It works well, but a busy merchant should run it on a dedicated RPC endpoint.
- **The ledger lives on the phone.** It's backed by the chain (every receipt links to its transaction), but a lost phone loses the shop names and notes.
- **Very illiquid tokens can't always be routed.** If Jupiter can't find a route for the exact amount, that token simply isn't offered.

## Where this is going

A till that takes any token is the first half. The second half is the merchant turning that USDC into naira, shillings or pesos in their own bank account without leaving the app, at the same market rate they charged at. That's the off-ramp work I've been doing for a while, and it's where Rachma goes next: one till, any token in, local money out, in every country where people already hold crypto and still pay for lunch in cash.

## What I'd tell someone building something similar

- **Use the standards.** Solana Pay and Mobile Wallet Adapter gave me interoperability with every wallet for free.
- **In payments, fix the output.** The merchant's amount is the number that can't move. Exact-output swaps make that the default.
- **Show liquidity, not just price.** For long-tail tokens, pool depth is the number that protects your users, and CoinGecko's onchain data gives you both in one call.
- **Size against total liquidity, not the top pool.** One pool can be a small slice of the market.
- **Simulate before you ask for a signature.** A clear error is a good experience. A failed transaction isn't.
- **Don't make people wait for a poll.** A websocket subscription on a reference key turns "is it there yet?" into a chime.
- **Test on a real phone early.** Most of my bugs only appeared on real hardware: the launcher, notification channels, NFC, the fingerprint prompt.

## Try it

Rachma runs on the Solana Seeker and other Android phones.

- **APK:** [github.com/thisisbigmike/rachma-mobile/releases/latest](https://github.com/thisisbigmike/rachma-mobile/releases/latest)
- **Code:** [github.com/thisisbigmike/rachma-mobile](https://github.com/thisisbigmike/rachma-mobile). Take whatever helps: the ExactOut payment builder, the liquidity warning, the websocket listener.
- **Questions or feedback:** find me on X at [@GreazeMike](https://x.com/GreazeMike).

Besides payments, it has a ledger with PDF receipts, price alerts on any Solana token, profit and loss for your trades, a trade journal with AI notes, and home-screen widgets for quick pay, sales and price alerts.

Data by CoinGecko.
