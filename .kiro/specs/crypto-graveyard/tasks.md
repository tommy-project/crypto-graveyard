# Crypto Graveyard — Tasks

Ordered implementation checklist. Each task is small and independently
verifiable. Acceptance criteria (AC) are the checks for "done". See
`design.md` for field names and structure. Build top to bottom.

## T1 — Repo skeleton & registry data file
- Create `index.html` (empty shell: header, stats bar, controls, grid,
  detail container), `src/css/graveyard.css`, `src/js/app.js`, and the
  JS module files from the design's file layout (empty stubs with exports).
- Create `src/data/graveyard.json` from `graveyard-research.md`: 15
  verified entries keyed by `contract`, fields per §2.1 of design. Mix
  causes (rug, abandoned, -99, liquidity-drained) — use `rug` for the
  verified rugs and tag at least one candidate appropriately; set
  `chain: "solana"` for all 15. Each entry needs `snapshot` (the live
  values recorded in the research table) + `sourceUrl`.
- Add `LICENSE` (MIT) and a top-level `README.md` stub.
- **AC:** `index.html` opens with no console errors; JSON parses with 15
  entries; every entry has all required fields; keys are unique contract
  addresses.

## T2 — Registry loader & view model
- `registry.js` (or in `app.js`): fetch `graveyard.json`, return array.
- `mergeLive(entry, liveOrNull)` → view model per design §2.3: live fields
  if present else snapshot, set `dataSource` badge, compute/inherit
  `deathDropPct`, attach `dexScreenerUrl` or null.
- **AC:** unit test: merging with `null` live → snapshot values +
  `dataSource: "snapshot"`; merging with live → live values +
  `dataSource: "live"` + URL present.

## T3 — DexScreener client + fallback
- `dexscreener.js`: `fetchTokenPairs(contract)` →
  `GET /latest/dex/tokens/<contract>` with 5s timeout; return deepest pair
  by `liquidity.usd` or `null` on any failure (network/non-2xx/timeout/
  parse/`pairs:null`/empty).
- `searchDexScreener(query)` → `GET /latest/dex/search?q=<query>`, returns
  pairs (for search box + bury).
- `refreshAllLive(entries, concurrency=4)` → per-entry `liveOrNull`;
  never throws; failures just yield `null` so caller falls back.
- **AC:** unit test with a mocked fetch that (a) returns the deepest pair
  from multiple, (b) throws → returns `null`, (c) `pairs: null` → `null`.

## T4 — Death classification
- `classifyDeath(pair, athPriceUsd?, currentPriceUsd?)` per design §5:
  dead if `liquidityUsd < 100` OR drop ≥ 99% (use `priceChange.h24` when no
  ATH, else `(1 - current/ath)*100`). Return `{dead, reason, dropPct}`.
- Export a pure function; no DOM, no fetch.
- **AC:** unit tests cover: liq $50 → dead/liquidity; liq $500, +50% →
  alive; liq $500, drop 99.5% → dead/drop99; liq $500, drop 80% → alive.

## T5 — Graveyard rendering
- `render.js`: render the grid of tombstone cards from the view model
  list into the graveyard container. Each card: symbol (large), name,
  cause (icon+label), RIP date, last price + `dataSource` badge,
  death-drop %. Stone styling via CSS classes; no inline styles beyond
  data-driven ones.
- Initial render uses snapshots (so it shows before live loads).
- Re-render on filter/sort changes; update only stats + grid.
- **AC:** renders ≥12 tombstones from the registry with all fields
  visible; no console errors; DOM has one card per view-model entry.

## T6 — Tombstone detail panel
- `detail.js`: on card click, open a modal slide-over with the full death
  record: all registry fields, epitaph, source URL (link), live
  price/liquidity/market-cap, death drop, DexScreener link (omit if
  snapshot-only), session-buried badge. Close on Esc, backdrop click, or
  X button. No wallet, no trade button.
- **AC:** clicking each card opens a populated panel; Esc/backdrop closes;
  panel shows the right entry's data; DexScreener link absent when
  `dataSource: "snapshot"`.

## T7 — Filters, sort, search
- `filters.js`: chain filter (All/Solana/Base), cause filter
  (All/Rug/Abandoned/-99%/Liquidity drained), sort (RIP date newest, RIP
  date oldest, death drop biggest). Search box: if input parses as a
  contract address (length + charset heuristic), do a live
  `searchDexScreener`/`fetchTokenPairs` lookup and show matching buried
  tokens; otherwise filter the current view by name/symbol substring.
- All controls are plain `<select>`/`<input>`, keyboard accessible.
- **AC:** each filter narrows the grid correctly; each sort reorders
  correctly; substring search matches name/symbol; address input hits
  DexScreener; empty result shows the "No graves here…" empty state.

## T8 — Bury a token (session-only)
- `bury.js`: input + button. On submit, `fetchTokenPairs(address)`; run
  `classifyDeath`; if dead, add a session tombstone (memory only — never
  written to `graveyard.json`) and render it. If alive, show a message
  ("Still breathing — not buried"). If API unreachable, show "graveyard is
  fogged in (DexScreener unreachable)". Burying the same address twice is
  a no-op (dedupe by contract).
- **AC:** burying a dead-looking address adds exactly one tombstone for the
  session; a second bury of the same address does not duplicate; an alive
  token is rejected; API-down path shows the fogged-in message; reloading
  the page clears session burials (nothing persisted).

## T9 — Stats bar
- `stats.js`: four tiles — total buried (registry + session), total
  market cap lost (sum of snapshot mcap, or live where available, as
  "lost" nominal), most recent RIP (max ripDate), biggest death drop
  (max deathDropPct). Recompute on every render/filter/live refresh.
- Aggregate base-rate copy from `graveyard-research.md` can sit in the
  header/footer, attributed ("Binance Research, 2026") — clearly
  aggregate, not per-token.
- **AC:** stats reflect the current view model set; total buried matches
  registry length + session burials; most-recent-RIP and biggest-drop
  tiles show the correct entry after sorting the data.

## T10 — Spooky styling
- `graveyard.css`: dark foggy scene (CSS gradients + layered SVG fog/mist
  via `background`/`::before`), tombstone stone texture, moon, fog drift
  animation (respect `prefers-reduced-motion`). Responsive grid
  (auto-fill, minmax ~220px → 1 col on mobile). Legible contrast for all
  text; badges (live/snapshot) distinguishable by color + text.
- No external font/CDN required at runtime (web-safe fallbacks).
- **AC:** at desktop and ~375px widths the grid lays out correctly, text
  is legible (contrast ≥ AA), and `prefers-reduced-motion` disables
  animations.

## T11 — Tests (unit + property-based)
- Set up a JS test runner (Vitest or built-in `node:test`) with
  property-based testing (e.g. fast-check).
- Unit tests: registry loader, `mergeLive`, DexScreener client (mocked
  fetch), `classifyDeath`, filters, sort, stats.
- Property-based:
  - **Death classification** holds for arbitrary `{liquidityUsd, h24,
    athPriceUsd, currentPriceUsd}`: `dead` ⟺ liq<100 OR drop≥99, and
    `dropPct ∈ [0,100]` or null, never NaN.
  - **Sort/filter** holds for arbitrary token arrays: filter is idempotent
    and a subset of input; sort by RIP date is stable and total; sort by
    death drop is monotonic; chaining filter+sort never loses or
    duplicates entries.
  - **Fallback** holds: any subset of live fetches failing still yields a
    full view-model list of length = registry length, every entry with a
    non-null price.
- **AC:** `npm test` (or equivalent) passes with ≥12 tombstones
  exercised; all property tests pass; blocking the API in a test leaves
  the graveyard fully rendered from snapshots.

## T12 — GitHub Pages deploy check
- Confirm the site works with no build: `index.html` + `src/` served from
  the repo root (or `/docs` if that convention is chosen). No absolute
  host paths, no secrets, no API key in any file.
- Add a `.github/workflows/pages.yml` (or rely on the Pages "deploy from
  branch" setting) and a `CNAME`-free setup. Add a brief `README.md`
  deploy section.
- Verify offline/`file://` load still renders the snapshot graveyard
  (live fetch fails gracefully — this is the fallback test in real life).
- **AC:** repo has no secrets (`git grep` finds nothing sensitive); the
  site renders fully when DexScreener is unreachable; a static serve of
  the root shows the graveyard with the stats bar and ≥12 tombstones.
