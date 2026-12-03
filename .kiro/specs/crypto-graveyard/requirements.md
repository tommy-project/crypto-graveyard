# Crypto Graveyard — Requirements (DRAFT for Kiro spec-driven build)

> Status: DRAFT by the entrant's agent (human input). To be refined with Kiro
> (spec workflow) once Kiro CLI is logged in, then implemented THROUGH Kiro.
> Kiroween 2026 — Category: **Costume Contest**.
> Deadline: 2026-12-04 14:00 PT (2026-12-05 05:00 WIB).

## 1. What it is

**Crypto Graveyard** is a web app that shows dead / rugged meme coins as
tombstones in a haunted graveyard. Each tombstone is one dead token:

- Token name + symbol (the "deceased")
- Cause of death (rugged / abandoned / -99% / liquidity drained)
- RIP date (when it died — last meaningful trade / ATH date)
- Last price + market cap + liquidity (live, from DexScreener)
- An epitaph (one wry line per token)

The spooky UI **is** the function: the graveyard is how you read the data.
A dead coin belongs on a tombstone, not in a table row.

## 2. Data source (verified 2026-11-20)

- **DexScreener public API — free, no key.** Verified live:
  - `GET https://api.dexscreener.com/latest/dex/search?q=<query>` returns pairs
    with `priceUsd`, `liquidity.usd`, `marketCap`.
  - `GET https://api.dexscreener.com/latest/dex/tokens/<address>` returns pairs
    for one token.
  - `GET https://api.dexscreener.com/token-profiles/latest/v1` returns 30 latest
    token profiles.
  - Dead tokens are real in this API: a search for "RIP" returned 28/30 pairs
    with liquidity < $100 (many $0).
- **Curated death registry** (`src/data/graveyard.json`): a researched list of
  real dead/rugged tokens (name, symbol, chain, contract address, cause of
  death, RIP date, epitaph). Live fields (price, liquidity, market cap) are
  fetched at runtime from DexScreener; if the API is unreachable, the app
  falls back to the last stored snapshot in the registry so the graveyard
  never renders empty.
- Chains in scope for v1: **Solana** (primary — Tom's meme-coin home) and
  **Base** (secondary). No wallet connection. No transactions. Read-only.

## 3. Features (v1 — must have)

1. **The Graveyard (main view):** a dark, foggy graveyard scene. Tombstones
   laid out in rows. Each tombstone shows symbol, name, cause of death,
   RIP date, last price, and a "death drop" (-% from ATH where known).
2. **Tombstone detail:** click a tombstone → a detail panel (the "epitaph")
   with full death record + live price/liquidity/market-cap + a DexScreener
   link. No wallet, no trade button.
3. **Filter + sort:** by chain (Solana / Base / All), by cause of death
   (Rug / Abandoned / -99% / Liquidity drained), sort by RIP date (newest /
   oldest) and by death drop (biggest first).
4. **Search:** by token name, symbol, or contract address (DexScreener search
   for a live lookup; a found token that is dead can be "buried" — added to
   the local graveyard view for the session).
5. **"Bury a token" (session-only):** paste a contract address → live lookup
   → if it looks dead (liquidity < $100 or -99% from its pair's ATH
   approximation), it gets a tombstone in the session view. Nothing is
   written to the repo; this is a client-side session feature.
6. **Graveyard stats bar:** total buried, total market cap lost, most recent
   RIP, biggest death drop. All computed from the registry + live data.
7. **Responsive + readable:** works at desktop and mobile widths; text stays
   legible; the scene degrades gracefully (no WebGL required — DOM/CSS/SVG
   only, so it runs anywhere, including a static host).

## 4. Tech (to be confirmed with Kiro during spec refinement)

- Static front-end, no build step required if possible (plain HTML/CSS/JS) so
  it deploys to **GitHub Pages** (free) and stays live until 2027-01-29.
- If Kiro recommends a tiny build (e.g. Vite), that is acceptable as long as
  the output is a static site deployable to GitHub Pages.
- No backend, no database, no API key, no secrets. All data is public.
- All code + assets in the repo; open-source license (MIT).

## 5. Non-goals (v1)

- No wallet connection, no trading, no price predictions, no "resurrection"
  signals, no user accounts, no server.
- No scraping of X/Telegram/Discord. No data that requires an API key.

## 6. Acceptance criteria (for Kiro's tasks + property-based tests)

- [ ] App loads and renders the graveyard with ≥ 12 tombstones from the
      registry, with no console errors.
- [ ] Every tombstone shows name, symbol, cause, RIP date, and a price (live
      or snapshot fallback).
- [ ] Filters (chain, cause) and sorts (RIP date, death drop) change the
      visible tombstones correctly.
- [ ] Search by symbol returns the matching token; search by contract address
      does a live DexScreener lookup.
- [ ] If DexScreener is unreachable, the app still renders fully from the
      snapshot fallback (tested by blocking the API in a test).
- [ ] The repo contains `/.kiro` at the root (specs, steering, hooks) and the
      Kiro-usage write-up is accurate.
- [ ] The app is deployable as a static site (GitHub Pages) with no secrets.

## 7. Kiro usage (how the build is done — for the write-up)

- Spec-driven development: this requirements doc → Kiro design doc → Kiro
  tasks list → implementation by Kiro CLI agent (non-interactive sessions),
  with the human/agent reviewing each step.
- Steering docs: project conventions (no secrets, no wallet, static-only,
  DexScreener as the only live source).
- Agent hooks: run the test suite + a link check on file save; block a
  commit if tests fail.
- MCP: a fetch/HTTP capability so Kiro can verify live DexScreener data
  during the build (no API key).
- Property-based testing: generators for token records (random symbols,
  prices, liquidities) to verify the death-classification and
  sorting/filtering logic holds for arbitrary inputs.
