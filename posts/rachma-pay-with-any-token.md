---
title: Pay with any token, get paid in exact USDC: the stack behind Rachma
description: How I turned a Solana Seeker into a till that takes any token and pays out exact USDC, using Solana Pay, NFC tap, Jupiter exact-output swaps and CoinGecko's onchain pool data. With the code, and everything that broke.
date: 2026-12-18
slug: rachma-pay-with-any-token
cover: /images/rachma/cover.png
og: /images/rachma/og.png
product: rachma
tags: payments, solana-pay, nfc, jupiter, coingecko, android
featured: true
---

In Nigeria, a lot of people hold crypto. Almost nobody pays for lunch with it.

The chain isn't the problem. Solana settles in under a second for a fraction of a cent. The problem is everything a person has to do around it. The shop wants naira. The customer holds SOL, BONK, JUP or whatever they bought last month. Somebody has to work out the rate, swap, copy an address, send, and then both of them stand there refreshing an explorer.

So for the CoinGecko × Superteam Long Tail hackathon I built **Rachma**, an Android app for the Solana Seeker. The merchant charges in their own money. The customer pays with any token they hold. The merchant always receives the exact USDC, and their phone chimes about a second after Solana confirms it.

This post is the stack behind it: what I picked, why, the code that does the work, and the things that broke. If you're building payments, a wallet, or anything that touches long-tail tokens, I hope it saves you a few days.

<video src="/media/rachma-demo.mp4" controls playsinline preload="metadata" poster="/images/rachma/video-poster.jpg"></video>

## The payment, end to end

1. **Charge.** The merchant picks a currency (12 of them, naira to Mexican peso) and types the price. The server converts it at the local market's sell rate for one USDC and rounds *up* to the micro-USDC, so the merchant is never a fraction short.
2. **Show.** The phone shows a QR code and, at the same time, turns itself into an NFC tag. The customer can scan it or tap their phone to it.
3. **Choose.** The customer's phone lists every token they hold that can cover the charge, each with what it costs and how deep its market is.
4. **Pay.** They pick one and sign once. The swap and the payment are one transaction.
5. **Paid.** The merchant's phone hears the transaction land, plays a "Payment received" chime, and books it in a ledger with a receipt.

No funds ever pass through my server. It quotes, builds and checks transactions; the customer's wallet signs and sends them.

![The charge screen: ₦5,000 shown as a QR code, while the phone also acts as an NFC tag](/images/rachma/charge.jpg)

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

**The reference key answers "did they pay?" without a database.** It's a throwaway public key that ends up in the payment transaction's account list. The merchant's phone just asks Solana for transactions that mention it. My server never has to store a charge.

## 2. NFC tap, with host card emulation

The QR code is the fallback; the tap is the part people smile at. While a charge is on screen, the merchant's phone emulates an NFC Forum Type 4 tag whose NDEF record is the Solana Pay link. Another phone, a POS terminal or any NFC reader can tap it, and the customer's phone opens the payment straight away.

The card-emulation library I used hadn't been updated since the old Android build system: it pulled from `jcenter`, had no `namespace`, and set a `package` in its manifest. None of that builds with current Gradle. A small patch fixed all three. If you go down the HCE path, budget time for the build, not the NFC.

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
    slippageBps: String(SLIPPAGE_BPS),
  })}`)
```

Then I build one versioned transaction. The trick is `destinationTokenAccount`: Jupiter sends the swap output straight into the *merchant's* USDC account, so there's no second transfer.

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

I expected to use CoinGecko for prices. I ended up leaning on it more for **liquidity**.

When someone pays with a memecoin, the danger isn't the price, it's the pool. If a token has $3,000 of liquidity and you sell $50 of it, the price impact eats you, and on a payment screen that's a customer overpaying without realising it. So every payment option shows its pool depth, and the app warns about anything shallow.

The workhorse is one endpoint. `/onchain/networks/solana/tokens/multi/{addresses}` with `include=top_pools` returns, in one call for up to 30 tokens, the price, the total liquidity across pools, and the top pool's change, volume and buyer and seller counts:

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

The warning itself is deliberately simple:

```ts
export function liquidityWarning(usdcNeeded: number, liquidityUsd: number | null, impactPct: number) {
  if (impactPct >= 2) return `Paying with this moves its price about ${impactPct.toFixed(1)}%.`
  if (liquidityUsd === null) return 'CoinGecko has no pool data for this token.'
  if (liquidityUsd < 20_000) return `Thin market: only $${Math.round(liquidityUsd).toLocaleString('en-US')} in its pools.`
  if (usdcNeeded > liquidityUsd * 0.01) return 'This payment is large next to the token’s pools.'
  return null
}
```

Options with a warning sink to the bottom; the rest are sorted by price impact. The customer still chooses, but the safe choice is the first one they see.

![A scanned ₦500 charge: the exact USDC and the merchant. My test wallet was nearly empty, so no token could cover it; with real balances each token is listed with its cost and pool depth.](/images/rachma/pay.jpg)

The other endpoints I use:

| Endpoint | What it does in Rachma |
| --- | --- |
| `/onchain/networks/solana/tokens/multi/{addresses}?include=top_pools` | Prices, liquidity and activity for a whole wallet in one call |
| `/onchain/search/pools` | Find any Solana token by name or address for price alerts |
| `/onchain/networks/solana/tokens/{address}/top_holders` | Alert when one wallet starts holding too much of a token |
| `/simple/price`, `/simple/token_price/solana` | Fallbacks, especially for stablecoins and exchange rates |

### Two lessons from the data

**Search returns lookalikes.** Search "Bonk" and you'll get a dozen tokens called Bonk. The real one has deep pools; the copies almost never do. Ranking results by liquidity put the real token first every time I tried:

```ts
return tokens.sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0))
```

It's not a guarantee, but it's a far better default than relevance for anything a user might send money to.

**Have a fallback for the token that matters most.** USDC sometimes came back from the onchain endpoint without a price, which made balances show "no price" for the one token that should never have that problem. Falling back to `/simple/token_price/solana` fixed it.

![Price alerts on any Solana token, ranked by liquidity so lookalikes sink](/images/rachma/alerts.jpg)

## 5. Local money at the real rate

In Nigeria, and in many of the markets I care about, the official rate and the rate people actually get are different numbers. A merchant who charges at the official rate loses money every time they cash out.

So Rachma prices a charge at the local market's *sell* rate for USDC: what the merchant actually gets when they sell it. It's cached for two minutes, and CoinGecko's exchange rates are the fallback for every currency. The home screen shows both sides of that market, buy and sell, so a merchant can see the spread for themselves.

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

When it fires, the app asks the server to confirm the payment really went to this merchant's USDC account with the right memo, then plays the chime. On my phone the chime plays about a second after confirmation. Polling every 2 seconds stays on as a backup, and if the merchant leaves the screen, a background task checks open charges and still sends the notification.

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

## What I'd tell someone building something similar

- **Use the standards.** Solana Pay and Mobile Wallet Adapter gave me interoperability with every wallet for free.
- **In payments, fix the output.** The merchant's amount is the number that can't move. Exact-output swaps make that the default.
- **Show liquidity, not just price.** For long-tail tokens, pool depth is the number that protects your users. CoinGecko's onchain data gives you both in one call.
- **Simulate before you ask for a signature.** A clear error is a good experience. A failed transaction isn't.
- **Don't make people wait for a poll.** A websocket subscription on a reference key turns "is it there yet?" into a chime.
- **Test on a real phone early.** Most of my bugs only appeared on real hardware: the launcher, notification channels, NFC, the fingerprint prompt.

## Try it

Rachma runs on the Solana Seeker and other Android phones.

- **APK:** [github.com/thisisbigmike/rachma-mobile/releases/latest](https://github.com/thisisbigmike/rachma-mobile/releases/latest)
- **Code:** [github.com/thisisbigmike/rachma-mobile](https://github.com/thisisbigmike/rachma-mobile)

Besides payments, it has a ledger with PDF receipts, price alerts on any Solana token, profit and loss for your trades, a trade journal with AI notes, and home-screen widgets for quick pay, sales and price alerts.

Data by CoinGecko.
