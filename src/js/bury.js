// bury.js — bury-a-token session feature (design §3.3, T8). Session-only:
// a burial is held in memory and never written to graveyard.json. Reloading
// the page clears session burials.

import { fetchTokenPairs, classifyDeath } from "./dexscreener.js";

/**
 * Normalize a raw DexScreener pair into the hybrid shape classifyDeath expects
 * ({liquidityUsd, priceUsd, priceChange:{h24}}). A raw pair nests liquidity as
 * `liquidity.usd` and ships `priceUsd` as a STRING, so passing it straight in
 * leaves liquidityUsd undefined and priceUsd not-a-number — the low-liquidity
 * check never fires and a drained token reads "alive" (the T7 lesson). Mirrors
 * the normalization in app.js doAddressLookup.
 * @param {object} pair  raw DexScreener pair
 * @returns {{liquidityUsd: number|null, priceUsd: number|null, priceChange: object}}
 */
function normalizePair(pair) {
  const priceChange =
    pair.priceChange && typeof pair.priceChange === "object" ? pair.priceChange : {};
  let priceUsd;
  if (typeof pair.priceUsd === "string") {
    const parsed = parseFloat(pair.priceUsd);
    priceUsd = Number.isNaN(parsed) ? null : parsed;
  } else if (typeof pair.priceUsd === "number") {
    priceUsd = pair.priceUsd;
  } else {
    priceUsd = null;
  }
  return {
    liquidityUsd:
      pair.liquidity && typeof pair.liquidity.usd === "number"
        ? pair.liquidity.usd
        : null,
    priceUsd,
    priceChange,
  };
}

/**
 * Build the live-fields overlay (design §2.2) from a raw DexScreener pair, so
 * the caller's mergeLive renders the burial with the real price/liquidity/
 * market-cap and DexScreener link instead of the zero snapshot. Same shape as
 * the overlay built in app.js doAddressLookup.
 * @param {object} pair  raw DexScreener pair
 * @param {{liquidityUsd: number|null, priceUsd: number|null, priceChange: object}} normalized
 * @returns {{priceUsd: number|null, liquidityUsd: number|null, marketCapUsd: number|null, priceChangeH24: number|null, pairCreatedAt: *, dexScreenerUrl: string|null}}
 */
function pairToOverlay(pair, normalized) {
  const priceChange = normalized.priceChange || {};
  return {
    priceUsd: normalized.priceUsd,
    liquidityUsd: normalized.liquidityUsd,
    marketCapUsd: typeof pair.marketCap === "number" ? pair.marketCap : null,
    priceChangeH24: typeof priceChange.h24 === "number" ? priceChange.h24 : null,
    pairCreatedAt: pair.pairCreatedAt != null ? pair.pairCreatedAt : null,
    dexScreenerUrl: typeof pair.url === "string" ? pair.url : null,
  };
}

/**
 * Synthesize the registry entry for a dead burial (design §3.3): name/symbol
 * from the pair's baseToken, chain from the pair, contract is the queried
 * address, cause is the classifyDeath reason, snapshot is zeros (no curated
 * history for this contract). Same shape as app.js synthesizeEntry.
 * @param {string} contract  trimmed contract address that was looked up
 * @param {object} pair  raw DexScreener pair
 * @param {{reason?: string}} death  classifyDeath result
 * @returns {{name: string, symbol: string, chain: string, contract: string, cause: string, snapshot: {priceUsd: number, liquidityUsd: number, marketCapUsd: number}}}
 */
function synthesizeEntry(contract, pair, death) {
  const baseToken = (pair && pair.baseToken) || {};
  return {
    name: baseToken.name != null ? baseToken.name : "",
    symbol: baseToken.symbol != null ? baseToken.symbol : "",
    chain: pair && pair.chainId != null ? pair.chainId : "",
    contract,
    cause: death && death.reason != null ? death.reason : "",
    snapshot: { priceUsd: 0, liquidityUsd: 0, marketCapUsd: 0 },
  };
}

/**
 * Bury a token by contract address for the current session.
 *
 * Flow: trim -> fetchTokenPairs(address) -> normalize -> classifyDeath. If
 * dead, synthesize a registry entry + live overlay (dedupe by contract against
 * the caller's sessionBurials) and return them so the caller can build the
 * view model, flag it session-buried, and push it. If alive, the caller reports
 * "Still breathing"; if the API is unreachable (fetchTokenPairs returns null),
 * "graveyard is fogged in (DexScreener unreachable)"; a repeat of an
 * already-buried contract is a no-op ("Already buried this session").
 *
 * bury.js must not import app.js (that would be circular), and the caller's
 * sessionBurials hold view models (mergeLive output) so burials render like any
 * tombstone. So buryToken does NOT push to sessionBurials itself: it dedupes
 * (reads by contract) and returns the raw entry + live overlay; the caller
 * builds the view model with mergeLive, sets sessionBuried, and pushes. This
 * also guarantees a burial is added exactly once.
 *
 * @param {string} address  contract address (trimmed internally)
 * @param {Array<object>} sessionBurials  caller's session-burial view models;
 *   read for dedupe by contract (each view model carries the entry's .contract)
 * @returns {Promise<{status: "buried"|"alive"|"unreachable"|"duplicate", entry?: object, liveOverlay?: object}>}
 *   "buried" carries {entry, liveOverlay}; the others carry only {status}
 */
export async function buryToken(address, sessionBurials) {
  const contract = typeof address === "string" ? address.trim() : "";
  if (!contract) return { status: "unreachable" };

  let pair = null;
  try {
    pair = await fetchTokenPairs(contract);
  } catch (err) {
    pair = null;
  }
  if (!pair) return { status: "unreachable" };

  // Normalize before classifying (the T7 lesson): a raw pair nests liquidity
  // as liquidity.usd and ships priceUsd as a string, so passing it straight in
  // makes low-liquidity dead tokens read "alive".
  const normalized = normalizePair(pair);
  const death = classifyDeath(normalized, null, normalized.priceUsd);
  if (!death || !death.dead) return { status: "alive" };

  // Dead: a repeat of an already-buried contract is a no-op (dedupe by
  // contract). sessionBurials are view models, which spread the entry, so each
  // carries the .contract to compare against.
  const burials = Array.isArray(sessionBurials) ? sessionBurials : [];
  if (burials.some((vm) => vm && vm.contract === contract)) {
    return { status: "duplicate" };
  }

  return {
    status: "buried",
    entry: synthesizeEntry(contract, pair, death),
    liveOverlay: pairToOverlay(pair, normalized),
  };
}
