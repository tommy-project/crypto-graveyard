# Crypto Graveyard — Death-registry research notes

> Researched 2026-11-20 (while waiting for Kiro login). Sources are live
> checks, not vibes. Every registry entry must be verified by contract
> address via DexScreener before it ships — name search is UNRELIABLE
> (namesakes everywhere).

## Verified dead (contract address + live check)

### 1. $MEME — Solana — VERIFIED DEAD
- Contract: `6sUvtyz34bswAztkwcabQQu5cuCSFpz9BQyBaUakpump`
- Launched on pump.fun 2026-11-10 19:41 UTC, rugged 0 min later (dev dump).
- Fell 84% in 8 min; deployer sold 100%; insiders net ~$843.
- Source: RugPullRadar (rugpullradar.online), "confirmed on-chain".
- DexScreener live check 2026-11-20: `pairs: null` — no live market at all.
  Consistent with dead. Cause: **Rug (dev dump)**. RIP: 2026-11-10.
- Same deployer has 10+ other flagged rugs ($RIG, $DCC, $ZERODAY, $BTC,
  $HUMANITY, $ZOTTER, $Traders, $MEMELLIONAIRE, $ELYSION, $VIBECAT, $NINU,
  $MEOW) — a serial-rugger cluster, good "serial killer" story for the
  graveyard if more of those addresses are verified the same way.

## Verified dead — batch 2 (2026-11-20, RugPullRadar front page + DexScreener)

All 8 below are RugPullRadar-confirmed rugs whose addresses were batch-verified
live on DexScreener 2026-11-20. Every one has liquidity < $100 except
GIGAGTA6 (liq $1,604 but market cap only $1,480 — still a corpse).

| # | Symbol | Contract (Solana) | Live price | Liquidity | Market cap |
|---|--------|-------------------|-----------|-----------|------------|
| 2 | FIONA | `2z332BiR5RTmwJoLCH4YLAZCCg8ddtJAkCnBF6DXzwpB` | 0.00001899 | $3.13 | $18,994 |
| 3 | PUPUDUCITY | `5quChSjtH3wMKDuhgbB5hLR9ohxGxmuCvV8g9zGBjr7y` | 0.00002091 | $47 | $20,914 |
| 4 | RUGGED | `AWBJauDK8KMsCkk8kq6Rb8vt9WxYcpybRbyMxNPrFXFC` | 0.000009693 | $0.50 | $9,693 |
| 5 | CI | `6KfzMcwguQQTSZxRGjNqXRe4XDN8H8DYKBTb3m6TAcdg` | 0.00001498 | $6.61 | $14,981 |
| 6 | RUGPULL | `F6nNvetVKozXh643Lu35R9abxNRDhTQoPDFVfBu5Xw7i` | 0.00004348 | $73.82 | $43,482 |
| 7 | WASTED | `4xrzgoWFhQG3dFmbQTLn3mERDxpKUgUTkEbAoDVbU1R6` | 0.00001014 | $1.93 | $10,145 |
| 8 | GIGAGTA6 | `62m53wENiTtLd7wqr1RUWeSb8Qs6i9Zx79jR4bxzpump` | 0.00000148 | $1,604.67 | $1,480 |
| 9 | PIPI | `wytT2qTR9eVvFGbajR9vTLpX79G56GbqCt7HwpaGEfK` | 0.000000004438 | $0 | $4 |

Registry status: **9 verified dead** ($MEME + these 8). Target 12–20 for v1.
RugPullRadar front page had 36 unique Solana rug addresses — 28 more are
available to verify the same way when Kiro builds the registry.

## Verified dead — batch 3 (2026-11-20, 6 NEW)

| # | Symbol | Contract (Solana) | Live price | Liquidity | Market cap |
|---|--------|-------------------|-----------|-----------|------------|
| 10 | ABTC | `EB4tc7hQygxMcxjB2bUXD1k7J4LBgbpNwiBxxkAkykLQ` | 0.00002065 | $1.21 | $20,652 |
| 11 | Christmas | `DGYufkLohbaEPfCLRBPtoQCCPPg4pGK8VytzkpGSEnNJ` | 0.00006797 | $0 | $67,978 |
| 12 | pupuducity | `58S2mcV3kQSBxg9V2KCcbFMzcagaT4SNNz1XwEXuHiqT` | 0.00001636 | $1.82 | $16,367 |
| 13 | mihao | `6E3qff613R4x1ojCrjQaXdHAzSxXC5zC2Y1nw3fmQGWj` | 0.000000004562 | $0 | $5 |
| 14 | CI | `2G1PtEfxddvHoNgouVsrBvfnNPB27irneNoRSvBvBGSR` | 0.00002313 | $5.21 | $23,139 |
| 15 | VGNA | `EskDUX3XC1xAUYnts6MYWDhFGni7y1rCcEboB2hoU3xo` | 0.00002841 | $5.37 | $28,410 |

Registry status: **15 verified dead** — target 12–20 for v1 MET. (Two batch-3
results, GIGAGTA6 + PIPI, were duplicates of batch 2.) Note: same symbol can
appear at different addresses (PUPUDUCITY vs pupuducity, CI twice) — the
registry keys on contract address, never on symbol.

## Candidates (need contract-address verification)

### BALD — Base — famous, address NOT yet verified
- Rugged during Base launch week, July 2023. "Founding trauma of Base's
  meme coin culture." Source: memecoin.wiki.
- DexScreener name search returns only namesakes (robinhood chain, different
  addresses). Do NOT use a name-search result. Need the exact Base contract
  address from a reliable source (e.g. BaseScan / the original coverage),
  then verify via DexScreener token lookup.

### ai16z — Solana — "declared dead", needs status check
- AI-agent meme coin, flagship of the AI-agent meta; rebranded to ElizaOS;
  declared dead by its founder in 2026 after a legal settlement.
  Source: memecoin.wiki. Needs a live DexScreener check (price/liquidity)
  to confirm it is actually dead vs merely down.

## Base rates (for the stats bar / copy)

- ~97% of memecoins have died or lost most trading volume (Binance Research,
  via CoinLaw / CoinCentral, Sep 2026).
- 81% of tracked memecoins fell 90%+ from peak; only 3.3% ever regained it.
- Average memecoin lifespan ~1 year.
- Pump.fun graduation rate fell to 0.26% (June 2026).
- 79,000 of ~87,000 early Pump.fun coins cratered below $100k market cap.
- These are aggregate stats, not per-token claims — safe for the stats bar
  with attribution ("Binance Research, 2026").

## Method for building the registry (for Kiro)

1. Take a candidate from a reputable rug tracker (RugPullRadar, or a
   well-documented case like BALD) WITH its contract address.
2. Verify the address on DexScreener (`/latest/dex/tokens/<address>`):
   - `pairs: null` or all pairs with liquidity < $100 → dead.
   - Record the live price/liquidity/market-cap as the snapshot fallback.
3. Record: name, symbol, chain, contract address, cause of death, RIP date,
   epitaph, source URL, snapshot (price/liq/mcap + block/checked date).
4. Target 12–20 entries for v1 (Solana primary, Base secondary). A mix of
   causes: Rug (dev dump), Abandoned, -99%, Liquidity drained.
5. NEVER invent a token, address, or death. If an address cannot be verified,
   the token does not enter the registry.

## Sources used
- https://rugpullradar.online/rug/solana/6sUvtyz34bswAztkwcabQQu5cuCSFpz9BQyBaUakpump
- https://memecoin.wiki/category/Coins
- https://coincentral.com/memecoin-statistics-2026-market-cap-returns-lifespan-data-and-why-97-fail/
- DexScreener public API (live checks 2026-11-20)
