// stats.js — stats bar (design §3.2, T9). Four tiles: total buried,
// total market cap lost, most recent RIP, biggest death drop. Computed from
// the current view model set (registry + session burials); recomputed on every
// render / filter / live refresh. Falls back to snapshot-derived values when
// no live data is available.

const EM_DASH = "\u2014";

/**
 * Compute the four stats-bar tiles from the current view models.
 *
 * Pure: no DOM, no network. Sums `display.marketCapUsd` (null/undefined -> 0)
 * for the nominal lost market cap; takes the maximum `ripDate` date string for
 * the most recent RIP; and selects the whole view model with the largest
 * `display.deathDropPct` (null/non-finite drops excluded) for the biggest
 * death drop. `mostRecentRip` and `biggestDeathDrop` are null when the list is
 * empty or no view model supplies a usable value.
 * @param {Array} viewModels
 * @returns {{totalBuried: number, totalMarketCapLost: number, mostRecentRip: string|null, biggestDeathDrop: object|null}}
 */
export function computeStats(viewModels) {
  const list = Array.isArray(viewModels) ? viewModels : [];

  let totalMarketCapLost = 0;
  let mostRecentRip = null;
  let biggestDeathDrop = null;
  let biggestDropPct = -Infinity;

  for (const vm of list) {
    if (!vm || typeof vm !== "object") continue;
    const display = vm.display || {};

    // Total market cap lost: sum display.marketCapUsd, treating anything that
    // is not a finite number as 0 (null/undefined/NaN/Infinity contribute 0).
    const mcap = display.marketCapUsd;
    if (typeof mcap === "number" && Number.isFinite(mcap)) {
      totalMarketCapLost += mcap;
    }

    // Most recent RIP: the maximum ripDate (a date string). Missing/empty
    // values never qualify, so an all-null list yields null.
    if (typeof vm.ripDate === "string" && vm.ripDate.length > 0) {
      if (mostRecentRip === null || vm.ripDate > mostRecentRip) {
        mostRecentRip = vm.ripDate;
      }
    }

    // Biggest death drop: the whole view model with the max deathDropPct.
    // null/non-finite drops are excluded; first max wins on ties.
    const drop = display.deathDropPct;
    if (typeof drop === "number" && Number.isFinite(drop) && drop > biggestDropPct) {
      biggestDropPct = drop;
      biggestDeathDrop = vm;
    }
  }

  return {
    totalBuried: list.length,
    totalMarketCapLost,
    mostRecentRip,
    biggestDeathDrop,
  };
}

/**
 * Render the stats bar into the four `[data-stat]` spans in index.html. Calls
 * computeStats on the view models and writes:
 *   - totalBuried: plain integer
 *   - totalMarketCapLost: "$" + rounded value, grouped (e.g. "$1,489")
 *   - mostRecentRip: the date string, or an em dash when null
 *   - biggestDeathDrop: "SYMBOL — N%" (drop rounded to a whole number), or an
 *     em dash when no view model has a drop
 * A no-op outside a browser (no `document`), so it stays safe to import in Node.
 * @param {Array} viewModels
 * @returns {void}
 */
export function renderStats(viewModels) {
  if (typeof document === "undefined") return;

  const stats = computeStats(viewModels);

  const totalBuriedEl = document.querySelector('[data-stat="totalBuried"]');
  if (totalBuriedEl) {
    totalBuriedEl.textContent = String(stats.totalBuried);
  }

  const mcapEl = document.querySelector('[data-stat="totalMarketCapLost"]');
  if (mcapEl) {
    mcapEl.textContent =
      "$" + Math.round(stats.totalMarketCapLost).toLocaleString("en-US");
  }

  const recentRipEl = document.querySelector('[data-stat="mostRecentRip"]');
  if (recentRipEl) {
    recentRipEl.textContent =
      stats.mostRecentRip != null ? stats.mostRecentRip : EM_DASH;
  }

  const biggestDropEl = document.querySelector('[data-stat="biggestDeathDrop"]');
  if (biggestDropEl) {
    biggestDropEl.textContent = formatBiggestDrop(stats.biggestDeathDrop);
  }
}

/**
 * Format the biggest-death-drop tile: "SYMBOL — N%" with the drop rounded to a
 * whole number, or an em dash when no view model has a usable drop.
 * @param {object|null} vm
 * @returns {string}
 */
function formatBiggestDrop(vm) {
  if (!vm) return EM_DASH;
  const symbol = vm.symbol != null ? String(vm.symbol) : "";
  const drop =
    vm.display && typeof vm.display.deathDropPct === "number"
      ? vm.display.deathDropPct
      : null;
  if (typeof drop !== "number" || !Number.isFinite(drop)) return EM_DASH;
  return symbol + " " + EM_DASH + " " + Math.round(drop) + "%";
}
