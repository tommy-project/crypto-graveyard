# Crypto Graveyard — Design

Companion to `requirements.md` and `graveyard-research.md`. v1 scope only.

## 1. Architecture

- **Static front-end, no backend, no build step.** Plain HTML/CSS/JS, served
  as-is by GitHub Pages. No framework, no bundler, no `node_modules` at
  runtime. Output must open from `file://` too (so tests can load it).
- **Single page (`index.html`).** All rendering is DOM/CSS/SVG — no WebGL,
  no canvas, so it runs anywhere including static hosts and locked-down
  browsers.
- **Read-only.** No wallet, no transactions, no accounts, no cookies, no
  server, no API key, no secrets in the repo. All data is public.
- **One live data source: DexScreener public API**, called client-side
  (fetch, no CORS proxy needed — DexScreener allows browser requests).
- **Snapshot fallback:** every registry entry stores a last-known snapshot
  of price/liquidity/market-cap. If DexScreener is unreachable or returns no
  usable pair for a token, the tombstone renders from the snapshot. The
  graveyard never renders empty.
- **File layout (flat, no build):**
  ```
  index.html
  src/css/graveyard.css
  src/js/app.js            # entry: load registry → render
  src/js/dexscreener.js    # API client + fallback + death classification
  src/js/render.js         # graveyard scene + tombstone cards
  src/js/detail.js         # tombstone detail panel
  src/js/filters.js        # chain/cause filters, sort, search
  src/js/bury.js           # bury-a-token session feature
  src/js/stats.js          # stats bar
  src/data/graveyard.json  # curated death registry (the seed)
  tests/                   # JS tests (Vitest or node:test), property-based
  ```
- **License:** MIT. Repo includes `/.kiro` (specs, steering, hooks).

## 2. Data model

### 2.1 Registry entry (`src/data/graveyard.json`, array of these)

Keyed by `contract` (contract address) — never by symbol (symbols repeat;
see PUPUDUCITY/pupuducity, CI twice in the research notes).

```jsonc
{
  "id": "meme-sol",                 // stable slug for DOM keys / tests
  "name": "MEME",
  "symbol": "$MEME",
  "chain": "solana",                // "solana" | "base"
  "contract": "6sUvtyz34bswAztkwcabQQu5cuCSFpz9BQyBaUakpump",
  "cause": "rug",                   // rug | abandoned | -99 | liquidity-drained
  "ripDate": "2026-11-10",           // ISO date
  "epitaph": "Devs do be dumping.",  // one wry line
  "sourceUrl": "https://rugpullradar.online/...",
  "snapshot": {                     // last verified live values
    "priceUsd": 0,
    "liquidityUsd": 0,
    "marketCapUsd": 0,
    "checkedAt": "2026-11-20"
  },
  "athPriceUsd": null,               // optional; for death-drop %
  "deathDropPct": 100                // optional; precomputed if known
}
```

The registry ships with ≥ 12 entries (15 already verified in the research
notes; 12–20 target). Mix of causes across Solana (primary) and Base
(secondary, once BALD's contract is verified).

### 2.2 Live DexScreener fields (overlaid at runtime, never persisted)

From `GET /latest/dex/tokens/<contract>` → `pairs[]`. Pick the pair with the
highest `liquidity.usd` (Solana pairs multiply; pick the deepest).

```jsonc
{
  "priceUsd":        pairs[i].priceUsd,
  "liquidityUsd":    pairs[i].liquidity.usd,
  "marketCapUsd":    pairs[i].marketCap,             // may be null
  "priceChangeH24":  pairs[i].priceChange.h24,      // %
  "pairCreatedAt":   pairs[i].pairCreatedAt,         // ISO ms
  "dexScreenerUrl":  pairs[i].url                    // link in detail panel
}
```

### 2.3 View model (what a tombstone renders)

Merge: registry entry + live fields (or snapshot fallback if live missing).

```jsonc
{
  ...registryEntry,
  display: {
    priceUsd, liquidityUsd, marketCapUsd,   // live if available else snapshot
    dataSource: "live" | "snapshot",        // badge on the tombstone
    deathDropPct,                            // registry value, or computed
    dexScreenerUrl                           // null when fallback only
  }
}
```

## 3. UI structure

Top to bottom, all on one page:

1. **Header** — title "Crypto Graveyard", fog/moon SVG, one-line tagline.
2. **Stats bar** — four tiles: total buried · total market cap lost · most
   recent RIP · biggest death drop. Computed from registry + live data.
   When live is down, computed from snapshots.
3. **Controls bar** — chain filter (All / Solana / Base), cause filter
   (All / Rug / Abandoned / -99% / Liquidity drained), sort (RIP date
   newest / RIP date oldest / death drop biggest), search box (name,
   symbol, or contract address), "Bury a token" button + input.
4. **Graveyard scene (main view)** — dark foggy background (CSS gradients +
   SVG fog/mist). Tombstone cards in a responsive CSS grid (auto-fill,
   minmax ~220px). No WebGL.
5. **Tombstone card** — SVG/stone-styled card showing: symbol (large),
   name, cause of death (icon + label), RIP date, last price (with
   `dataSource` badge: live vs snapshot), death drop %. Hover lifts the
   stone; click opens detail.
6. **Detail panel** — modal slide-over. Full death record (all registry
   fields incl. epitaph + source link), live price/liquidity/market-cap,
   death drop, DexScreener link, "buried in this session" indicator if
   applicable. No wallet, no trade button. Close on Esc / backdrop click.
7. **Empty state** — if filters/search match nothing: a single foggy
   "No graves here…" tombstone. (The registry itself is never empty.)

Mobile: grid collapses to 1 column; stats bar wraps; controls stack.

## 4. DexScreener integration & fallback

### 4.1 Endpoints (all public, no key, verified 2026-11-20)

| Use case | Endpoint |
|---|---|
| Refresh a registry token's live fields | `GET https://api.dexscreener.com/latest/dex/tokens/<contract>` |
| Search by name/symbol (search box, non-address query) | `GET https://api.dexscreener.com/latest/dex/search?q=<query>` |
| Bury-a-token (paste contract) | `GET https://api.dexscreener.com/latest/dex/tokens/<address>` |
| Available, not required for v1 | `GET https://api.dexscreener.com/token-profiles/latest/v1` |

For `/tokens/<address>`: `pairs: null` or `pairs: []` → token has no live
market → dead → use snapshot. Pick the deepest pair by `liquidity.usd`.

### 4.2 Load flow

1. Load `graveyard.json` (local fetch — always succeeds, ships in repo).
2. Render the graveyard immediately from **snapshot data** so the page is
   never blank and tests can run offline.
3. Concurrently, refresh live fields per token via `/tokens/<contract>`
   with a small concurrency cap (e.g. 4) and a per-request timeout
   (~5s). On any failure (network error, non-2xx, timeout, parse error,
   no usable pair), keep the snapshot for that token and mark
   `dataSource: "snapshot"`.
4. Re-render only changed tombstones + stats bar as live data lands.

### 4.3 Fallback rules (must hold even if API is fully blocked)

- A tombstone renders with `dataSource: "snapshot"` and shows the stored
  price/liquidity/market-cap if live fetch fails for that token.
- Stats bar falls back to snapshot-derived values if no live data at all.
- "Bury a token" requires a live lookup (it is a live feature). If the API
  is down, bury returns a clear "graveyard is fogged in (DexScreener
  unreachable)" message instead of burying.
- Detail panel always renders from whatever is available; the DexScreener
  link is omitted when only snapshot data exists.

## 5. Death classification (used for bury-a-token + optional stats)

Heuristic from requirements: a token is dead if **liquidityUsd < $100** OR
**price is down ≥ 99% from its pair's high**. For live pairs, use
`priceChange.h24`/pair history as the drop proxy; for registry entries the
cause is curated and `deathDropPct` is stored.

Function signature (pure, tested):
```ts
classifyDeath(pair: { liquidityUsd: number, priceChange?: { h24?: number } },
              athPriceUsd?: number, currentPriceUsd?: number)
  => { dead: boolean, reason: "liquidity" | "drop99" | "alive", dropPct: number|null }
```

## 6. Non-goals carried from requirements

No wallet, no trading, no resurrection signals, no accounts, no server,
no scraping of socials, no data needing a key, no invented tokens.
