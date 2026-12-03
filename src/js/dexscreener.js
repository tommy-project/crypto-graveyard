// dexscreener.js — DexScreener public API client + fallback + death
// classification. T3 implements the client/fallback here; classifyDeath
// (T4) stays a stub. No DOM, no persistence; the live client never throws —
// callers fall back to the stored snapshot on any failure (see design §4).
// Uses the browser fetch API only (no Node-only APIs); Node >= 18 provides
// the same globals, so the same code runs under tests.

const DEXSCREENER_BASE = "https://api.dexscreener.com";
const REQUEST_TIMEOUT_MS = 5000;

/**
 * Read a pair's liquidity in USD as a finite number, or 0 when missing. Used
 * only to rank pairs; a pair without a liquidity figure still counts (as 0).
 * @param {object} pair
 * @returns {number}
 */
function pairLiquidityUsd(pair) {
  const liq = pair && pair.liquidity && pair.liquidity.usd;
  return typeof liq === "number" && Number.isFinite(liq) ? liq : 0;
}

/**
 * Pick the deepest pair from a DexScreener `pairs` array by liquidity.usd
 * (design §4.1). Returns null for a missing/non-array/empty list. Ties keep the
 * earliest pair (stable).
 * @param {any} pairs
 * @returns {object|null}
 */
function pickDeepestPair(pairs) {
  if (!Array.isArray(pairs) || pairs.length === 0) return null;
  let deepest = pairs[0];
  let deepestLiq = pairLiquidityUsd(deepest);
  for (let i = 1; i < pairs.length; i++) {
    const liq = pairLiquidityUsd(pairs[i]);
    if (liq > deepestLiq) {
      deepestLiq = liq;
      deepest = pairs[i];
    }
  }
  return deepest;
}

/**
 * Normalize a raw DexScreener pair into the live-fields overlay (design §2.2).
 * Returns null when the pair is missing/malformed. marketCap and priceChange
 * may legitimately be null on the API side.
 * @param {object|null} pair
 * @returns {object|null}
 */
function pairToLiveFields(pair) {
  if (!pair || typeof pair !== "object") return null;
  const pc = pair.priceChange && typeof pair.priceChange === "object" ? pair.priceChange : {};
  return {
    priceUsd: typeof pair.priceUsd === "number" ? pair.priceUsd : null,
    liquidityUsd:
      pair.liquidity && typeof pair.liquidity.usd === "number" ? pair.liquidity.usd : null,
    marketCapUsd: typeof pair.marketCap === "number" ? pair.marketCap : null,
    priceChangeH24: typeof pc.h24 === "number" ? pc.h24 : null,
    pairCreatedAt: pair.pairCreatedAt != null ? pair.pairCreatedAt : null,
    dexScreenerUrl: typeof pair.url === "string" ? pair.url : null,
  };
}

/**
 * Fetch a URL with a 5s abort timeout. Resolves to the Response on 2xx, or null
 * on any failure (network error, non-2xx, timeout). Never throws.
 * @param {string} url
 * @returns {Promise<Response|null>}
 */
async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok ? res : null;
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch the deepest pair for a contract from /latest/dex/tokens/<contract>.
 * Returns null on any failure (network error, non-2xx, timeout, parse error,
 * `pairs: null` / empty) — callers then fall back to the snapshot. 5s timeout.
 * @param {string} contract
 * @returns {Promise<object|null>} the deepest raw pair, or null
 */
export async function fetchTokenPairs(contract) {
  if (!contract) return null;
  const res = await fetchWithTimeout(
    `${DEXSCREENER_BASE}/latest/dex/tokens/${encodeURIComponent(contract)}`
  );
  if (!res) return null;
  try {
    const data = await res.json();
    return pickDeepestPair(data && data.pairs);
  } catch (err) {
    return null;
  }
}

/**
 * Search DexScreener by name/symbol (search box + bury). Returns the `pairs`
 * array from /latest/dex/search?q=<query>, or [] on any failure. Never throws.
 * @param {string} query
 * @returns {Promise<object[]>}
 */
export async function searchDexScreener(query) {
  if (!query) return [];
  const res = await fetchWithTimeout(
    `${DEXSCREENER_BASE}/latest/dex/search?q=${encodeURIComponent(query)}`
  );
  if (!res) return [];
  try {
    const data = await res.json();
    return Array.isArray(data && data.pairs) ? data.pairs : [];
  } catch (err) {
    return [];
  }
}

/**
 * Refresh live fields for every registry entry, capping concurrency (default
 * 4). Never throws: a failed fetch yields null for that entry so the caller
 * falls back to its snapshot. Returns the normalized live-fields overlay
 * (design §2.2) per entry, or null where no usable pair was found.
 * @param {Array<object>} entries
 * @param {number} [concurrency=4]
 * @returns {Promise<Array<object|null>>}
 */
export async function refreshAllLive(entries, concurrency = 4) {
  const list = Array.isArray(entries) ? entries : [];
  const n = list.length;
  const results = new Array(n).fill(null);
  if (n === 0) return results;

  const cap = Math.max(1, Math.floor(concurrency) || 1);
  let cursor = 0;

  async function worker() {
    while (true) {
      const i = cursor;
      cursor += 1;
      if (i >= n) break;
      const entry = list[i];
      try {
        const pair = await fetchTokenPairs(entry && entry.contract);
        results[i] = pairToLiveFields(pair);
      } catch (err) {
        results[i] = null;
      }
    }
  }

  const workers = [];
  for (let i = 0; i < Math.min(cap, n); i++) workers.push(worker());
  await Promise.all(workers);
  return results;
}

/**
 * Pure death classifier (T4). Classifies a token's death from live data
 * without fetching anything — no DOM, no network, no side effects.
 *
 * Returns { dead, reason, dropPct }:
 *   - dead is true when the pool's liquidity is low
 *     (`pair.liquidityUsd < 100`) OR the price dropped >= 99%.
 *   - The price drop is `pair.priceChange.h24` when `athPriceUsd` is not
 *     given, otherwise `(1 - currentPriceUsd / athPriceUsd) * 100`.
 *     `currentPriceUsd` falls back to `pair.priceUsd` when not provided.
 *   - dropPct is the computed drop clamped to [0, 100], or null when it
 *     cannot be computed (never NaN).
 *   - reason is "liquidity-drained" when dead by low liquidity, "-99" when
 *     dead by the 99% drop, "alive" when not dead.
 *
 * @param {{liquidityUsd?: number, priceUsd?: number, priceChange?: {h24?: number}}} pair
 * @param {number} [athPriceUsd]
 * @param {number} [currentPriceUsd]
 * @returns {{dead: boolean, reason: "liquidity-drained"|"-99"|"alive", dropPct: number|null}}
 */
export function classifyDeath(pair, athPriceUsd, currentPriceUsd) {
  const p = pair && typeof pair === "object" ? pair : {};

  // Low liquidity: dead by a drained pool only when a finite figure < 100 is known.
  const liqRaw = p.liquidityUsd;
  const liquidityLow =
    typeof liqRaw === "number" && Number.isFinite(liqRaw) && liqRaw < 100;

  // Current price: prefer the explicit arg, fall back to the pair's price.
  const currentPriceUsdNum =
    typeof currentPriceUsd === "number" && Number.isFinite(currentPriceUsd)
      ? currentPriceUsd
      : null;
  const pairPriceUsd =
    typeof p.priceUsd === "number" && Number.isFinite(p.priceUsd) ? p.priceUsd : null;

  // Compute the price drop percentage, clamped to [0, 100] or null.
  let dropPct = null;
  const athValid =
    typeof athPriceUsd === "number" && Number.isFinite(athPriceUsd) && athPriceUsd > 0;
  if (athValid) {
    const currentPrice = currentPriceUsdNum != null ? currentPriceUsdNum : pairPriceUsd;
    if (currentPrice != null && Number.isFinite(currentPrice) && currentPrice >= 0) {
      const drop = (1 - currentPrice / athPriceUsd) * 100;
      if (Number.isFinite(drop)) {
        dropPct = Math.min(100, Math.max(0, drop));
      }
    }
  } else {
    // No usable ATH: use the pair's 24h price change. priceChange.h24 is a
    // signed percentage (a decline is negative), so the drop magnitude is -h24.
    const pc = p.priceChange && typeof p.priceChange === "object" ? p.priceChange : {};
    const h24 = typeof pc.h24 === "number" && Number.isFinite(pc.h24) ? pc.h24 : null;
    if (h24 != null) {
      const drop = -h24;
      dropPct = Math.min(100, Math.max(0, drop));
    }
  }

  const dropDead = dropPct != null && dropPct >= 99;

  if (liquidityLow) {
    return { dead: true, reason: "liquidity-drained", dropPct };
  }
  if (dropDead) {
    return { dead: true, reason: "-99", dropPct };
  }
  return { dead: false, reason: "alive", dropPct };
}
