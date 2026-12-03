// app.js — entry point: load registry -> render.
//
// This file wires the modules together. Implementation lands across T2-T10.
//
//   T2  registry loader + mergeLive (view model)   <-- this file
//   T3  DexScreener client + fallback              (./dexscreener.js)
//   T4  death classification                        (./dexscreener.js)
//   T5  graveyard + tombstone rendering             (./render.js)
//   T6  detail panel                                (./detail.js)
//   T7  filters / sort / search                     (./filters.js)
//   T8  bury-a-token session feature                 (./bury.js)
//   T9  stats bar                                    (./stats.js)
//
// Imports are added as each task is implemented. Kept minimal so the page
// shell loads with no side effects; init() is the entry called by the page
// bootstrap once rendering (T5+) lands.

// T7 wiring uses the pure filter/sort/search helpers (filters.js) and the
// DexScreener client + death classifier (dexscreener.js). They have no risky
// transitive deps, so they import statically here; render.js stays a dynamic
// import in init() so a missing detail.js can never break the page shell.
import { filterByChain, filterByCause, sortEntries, searchEntries } from "./filters.js";
import { fetchTokenPairs, classifyDeath } from "./dexscreener.js";
import { buryToken } from "./bury.js";
import { renderStats } from "./stats.js";

/**
 * Load the curated death registry (graveyard.json). It ships in the repo, so
 * this is a plain local fetch that succeeds under normal serving; tests can
 * stub fetch or pass a custom URL. Returns the array of entries (design §2.1).
 * @param {string} [url="./src/data/graveyard.json"]
 * @returns {Promise<Array<object>>}
 */
export async function loadRegistry(url = "./src/data/graveyard.json") {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load registry (${res.status}): ${url}`);
  }
  const entries = await res.json();
  return Array.isArray(entries) ? entries : [];
}

/**
 * Resolve a tombstone's death-drop %: inherit the curated registry value when
 * present, else derive it from the all-time high and a current price when both
 * are known. Result is clamped to [0, 100]; null when it cannot be computed.
 * @param {object} entry
 * @param {number|null|undefined} currentPriceUsd
 * @returns {number|null}
 */
function resolveDeathDropPct(entry, currentPriceUsd) {
  if (typeof entry.deathDropPct === "number" && Number.isFinite(entry.deathDropPct)) {
    return entry.deathDropPct;
  }
  const ath = entry.athPriceUsd;
  if (
    typeof ath === "number" && ath > 0 &&
    typeof currentPriceUsd === "number" && Number.isFinite(currentPriceUsd) && currentPriceUsd >= 0
  ) {
    const drop = (1 - currentPriceUsd / ath) * 100;
    return Math.max(0, Math.min(100, drop));
  }
  return null;
}

/**
 * Merge a registry entry with live DexScreener fields (or null) into the
 * tombstone view model per design §2.3. Live fields win when a usable pair
 * exists; the stored snapshot is the fallback otherwise.
 *
 * `liveOrNull` is the normalized live-fields overlay from refreshAllLive
 * (design §2.2): {priceUsd, liquidityUsd, marketCapUsd, priceChangeH24,
 * pairCreatedAt, dexScreenerUrl}. Pass null when no live pair was found.
 *
 * The returned view model spreads the registry entry and adds a `display`
 * block: the price/liquidity/market-cap to show, a "live"|"snapshot" badge
 * (dataSource), the resolved death-drop %, and the DexScreener URL (null when
 * only the snapshot is available — the detail panel then omits the link).
 *
 * @param {object} entry  registry entry (has a `snapshot` block)
 * @param {object|null} liveOrNull  normalized live fields, or null
 * @returns {object} view model: {...entry, display: {...}} per design §2.3
 */
export function mergeLive(entry, liveOrNull) {
  const snap = entry && entry.snapshot ? entry.snapshot : {};
  const live = liveOrNull != null && typeof liveOrNull === "object" ? liveOrNull : null;
  const hasLive = live != null && live.priceUsd != null;

  if (hasLive) {
    return {
      ...entry,
      display: {
        priceUsd: live.priceUsd,
        liquidityUsd: live.liquidityUsd,
        marketCapUsd: live.marketCapUsd != null ? live.marketCapUsd : null,
        dataSource: "live",
        deathDropPct: resolveDeathDropPct(entry, live.priceUsd),
        dexScreenerUrl: live.dexScreenerUrl != null ? live.dexScreenerUrl : null,
      },
    };
  }

  return {
    ...entry,
    display: {
      priceUsd: snap.priceUsd != null ? snap.priceUsd : 0,
      liquidityUsd: snap.liquidityUsd != null ? snap.liquidityUsd : 0,
      marketCapUsd: snap.marketCapUsd != null ? snap.marketCapUsd : 0,
      dataSource: "snapshot",
      deathDropPct: resolveDeathDropPct(entry, snap.priceUsd),
      dexScreenerUrl: null,
    },
  };
}

// Full snapshot view-model list, kept module-level so the control handlers can
// recompute the visible list without reloading the registry (T7).
let snapshotViewModels = [];

// T8: session-only burials (view models). Held in memory only — never written
// to graveyard.json, never persisted (no localStorage); reloading the page
// clears them. Prepended to the list-mode base list so a burial renders
// immediately and participates in filter/sort/search like any tombstone.
let sessionBurials = [];

/**
 * Heuristic: does the trimmed search input look like a contract address
 * rather than a name/symbol substring? Per design §3.3, an address is length
 * >= 32 and only base58/hex characters (no spaces). The allowed set is the
 * union of base58 (excludes 0, O, I, l) and hex (0-9, a-f, A-F): digits,
 * uppercase A-Z minus I and O, lowercase a-z minus l. A name/symbol never
 * reaches 32 chars of only that set, so this switches search to a live lookup.
 * @param {string} value  already-trimmed search input
 * @returns {boolean}
 */
function looksLikeAddress(value) {
  return (
    typeof value === "string" &&
    value.length >= 32 &&
    /^[0-9A-HJ-NP-Za-km-z]+$/.test(value)
  );
}

/**
 * Build the synthesized registry entry for a dead live-lookup result, ready for
 * mergeLive (design §3.3, T7). name/symbol come from the pair's baseToken, chain
 * from the pair, contract is the queried address, cause is the classifyDeath
 * reason, and the snapshot is zeros (no curated history for this contract).
 * @param {string} query  the contract address that was looked up
 * @param {object} pair  raw DexScreener pair from fetchTokenPairs
 * @param {{reason?: string}} death  classifyDeath result
 * @returns {object} synthesized registry entry
 */
function synthesizeEntry(query, pair, death) {
  const baseToken = (pair && pair.baseToken) || {};
  return {
    name: baseToken.name != null ? baseToken.name : "",
    symbol: baseToken.symbol != null ? baseToken.symbol : "",
    chain: pair && pair.chainId != null ? pair.chainId : "",
    contract: query,
    cause: death && death.reason != null ? death.reason : "",
    snapshot: { priceUsd: 0, liquidityUsd: 0, marketCapUsd: 0 },
  };
}

/**
 * Initialize the graveyard page: load the registry, build the snapshot view
 * models, render the initial grid, then wire the controls (T7).
 *
 * The full snapshot view-model list is kept module-level (`snapshotViewModels`)
 * so the control handlers can recompute the visible list without reloading. On
 * any control change/input the visible list is recomputed filter-by-chain ->
 * filter-by-cause -> search -> sort, then re-rendered; an empty visible list
 * renders the foggy empty state instead of a blank grid.
 *
 * When the trimmed search input looks like a contract address (design §3.3),
 * it switches from substring filtering to a debounced (300ms) live DexScreener
 * lookup: a dead contract renders a single tombstone synthesized from the pair
 * via mergeLive (zero snapshot -> snapshot display); anything else (no pair, or
 * the pair is alive) renders the empty state. Stale lookups are ignored: only
 * the latest scheduled query's result renders, and leaving address mode cancels
 * any in-flight lookup.
 *
 * Rendering is gated on render.js being importable; if it is not present,
 * init() renders nothing and wires no controls. Stats/detail/bury land later.
 * @returns {Promise<void>}
 */
export async function init() {
  if (typeof document === "undefined") return; // no-op outside a browser

  let entries = [];
  try {
    entries = await loadRegistry();
  } catch (err) {
    entries = [];
  }

  // Snapshot view models: live overlay is null -> mergeLive falls back to the
  // stored snapshot per entry (design §2.3, §4.3). Kept module-level so the
  // control handlers can recompute the visible list without reloading.
  snapshotViewModels = entries.map((entry) => mergeLive(entry, null));

  const grid = document.getElementById("graveyard-grid");
  if (!grid) return;

  // Render only if render.js exists (dynamic import so a missing module never
  // breaks the page shell). Wiring also needs renderGraveyard, so bail when it
  // is unavailable.
  let renderGraveyard = null;
  try {
    const mod = await import("./render.js");
    if (mod && typeof mod.renderGraveyard === "function") {
      renderGraveyard = mod.renderGraveyard;
    }
  } catch (err) {
    // render.js unavailable: nothing to render yet.
  }
  if (typeof renderGraveyard !== "function") return;

  const chainEl = document.getElementById("filter-chain");
  const causeEl = document.getElementById("filter-cause");
  const sortEl = document.getElementById("sort");
  const searchEl = document.getElementById("search");

  const EMPTY_TEXT = "No graves here\u2026";

  // Render the visible list into the grid: tombstones when results exist, or a
  // single foggy empty-state tombstone when the list is empty (never blank).
  function renderVisible(visible) {
    // Stats describe the whole graveyard (registry + session burials), not the
    // current filtered/visible list, so they hold steady across filter/sort/
    // search and address-lookup modes (design §3.2, T9 AC: total buried matches
    // registry length + session burials even when a filter is active).
    renderStats([...sessionBurials, ...snapshotViewModels]);

    const list = Array.isArray(visible) ? visible : [];
    if (list.length > 0) {
      renderGraveyard(list, grid); // clears the grid, then appends tombstones
      return;
    }
    grid.textContent = "";
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = EMPTY_TEXT;
    grid.appendChild(empty);
  }

  // List-mode recompute: filter -> cause -> search -> sort -> render.
  function recomputeList() {
    const chain = chainEl ? chainEl.value : "all";
    const cause = causeEl ? causeEl.value : "all";
    const sortKey = sortEl ? sortEl.value : "rip-newest";
    const query = searchEl ? searchEl.value : "";

    // T8: session burials (view models) come first so a burial renders
    // immediately and flows through filter/sort/search like any tombstone.
    let visible = [...sessionBurials, ...snapshotViewModels];
    visible = filterByChain(visible, chain);
    visible = filterByCause(visible, cause);
    visible = searchEntries(visible, query);
    visible = sortEntries(visible, sortKey);
    renderVisible(visible);
  }

  // Address-mode live lookup state (debounced + staleness-tracked).
  let addressTimer = null;
  let addressSeq = 0;

  function cancelAddressLookup() {
    if (addressTimer != null) {
      clearTimeout(addressTimer);
      addressTimer = null;
    }
    addressSeq += 1; // invalidate any in-flight lookup
  }

  async function doAddressLookup(query, seq) {
    let pair = null;
    try {
      pair = await fetchTokenPairs(query);
    } catch (err) {
      pair = null;
    }
    if (seq !== addressSeq) return; // stale: a newer query superseded this one
    let visible = [];
    if (pair) {
      // Normalize the raw DexScreener pair into the hybrid shape classifyDeath
      // expects ({liquidityUsd, priceUsd, priceChange:{h24}}). A raw pair nests
      // liquidity as liquidity.usd and ships priceUsd as a string, so passing it
      // straight in leaves liquidityUsd undefined and priceUsd not-a-number —
      // the low-liquidity check never fires and the token reads "alive".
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
      const normalized = {
        liquidityUsd:
          pair.liquidity && typeof pair.liquidity.usd === "number"
            ? pair.liquidity.usd
            : null,
        priceUsd,
        priceChange,
      };
      const death = classifyDeath(normalized, null, normalized.priceUsd);
      if (death && death.dead) {
        // Show the live DexScreener values on the tombstone instead of the
        // zero snapshot: build the live-fields overlay (design §2.2) from the
        // raw pair and let mergeLive render "live" with the real price,
        // liquidity, market-cap, and the DexScreener link.
        const liveOverlay = {
          priceUsd,
          liquidityUsd: normalized.liquidityUsd,
          marketCapUsd: typeof pair.marketCap === "number" ? pair.marketCap : null,
          priceChangeH24: typeof priceChange.h24 === "number" ? priceChange.h24 : null,
          pairCreatedAt: pair.pairCreatedAt != null ? pair.pairCreatedAt : null,
          dexScreenerUrl: typeof pair.url === "string" ? pair.url : null,
        };
        visible = [mergeLive(synthesizeEntry(query, pair, death), liveOverlay)];
      }
    }
    renderVisible(visible); // no pair / not dead -> empty state
  }

  function scheduleAddressLookup(query) {
    cancelAddressLookup(); // clears any pending timer + bumps seq
    const seq = addressSeq;
    addressTimer = setTimeout(() => {
      addressTimer = null;
      doAddressLookup(query, seq);
    }, 300);
  }

  // Unified control handler: address mode does a debounced live lookup; list
  // mode recomputes the filtered/sorted visible list immediately.
  function refresh() {
    const raw = searchEl ? searchEl.value : "";
    const query = raw.trim();
    if (looksLikeAddress(query)) {
      scheduleAddressLookup(query);
    } else {
      cancelAddressLookup();
      recomputeList();
    }
  }

  // Initial render (an empty registry -> empty state, never blank).
  renderVisible(snapshotViewModels);

  // Wire the controls: selects on change, search on input.
  if (chainEl) chainEl.addEventListener("change", refresh);
  if (causeEl) causeEl.addEventListener("change", refresh);
  if (sortEl) sortEl.addEventListener("change", refresh);
  if (searchEl) searchEl.addEventListener("input", refresh);

  // T8: bury-a-token (session-only). A visitor buries a contract for the
  // current session only — nothing is persisted; reloading clears burials.
  // buryToken does the fetch + normalize + classify and returns a status the
  // caller acts on. On a burial, build the view model with mergeLive, flag it
  // session-buried (the detail panel then shows the "Buried this session"
  // badge), push it to sessionBurials, and refresh the grid.
  const buryForm = document.getElementById("bury-form");
  const buryAddressEl = document.getElementById("bury-address");
  const buryStatusEl = document.getElementById("bury-status");

  const BURY_MESSAGES = {
    buried: "Buried this session",
    alive: "Still breathing \u2014 not buried",
    unreachable: "graveyard is fogged in (DexScreener unreachable)",
    duplicate: "Already buried this session",
  };

  function setBuryStatus(text) {
    if (buryStatusEl) buryStatusEl.textContent = text != null ? String(text) : "";
  }

  if (buryForm) {
    buryForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const address = (buryAddressEl ? buryAddressEl.value : "").trim();

      let result;
      try {
        result = await buryToken(address, sessionBurials);
      } catch (err) {
        result = { status: "unreachable" };
      }
      if (!result || typeof result !== "object") {
        result = { status: "unreachable" };
      }

      switch (result.status) {
        case "buried": {
          // Guard a double-submit race: buryToken dedupes too, but two
          // concurrent submits can both pass before either is pushed, so
          // recheck here before adding the view model.
          const contract = result.entry && result.entry.contract;
          if (
            contract != null &&
            sessionBurials.some((vm) => vm && vm.contract === contract)
          ) {
            setBuryStatus(BURY_MESSAGES.duplicate);
          } else {
            const vm = mergeLive(result.entry, result.liveOverlay);
            vm.sessionBuried = true;
            sessionBurials.push(vm);
            setBuryStatus(BURY_MESSAGES.buried);
            if (buryAddressEl) buryAddressEl.value = ""; // clear on success
          }
          // Render the new tombstone immediately (list mode).
          cancelAddressLookup();
          recomputeList();
          break;
        }
        case "alive":
          setBuryStatus(BURY_MESSAGES.alive);
          break;
        case "duplicate":
          setBuryStatus(BURY_MESSAGES.duplicate);
          break;
        case "unreachable":
        default:
          setBuryStatus(BURY_MESSAGES.unreachable);
          break;
      }
    });
  }
}

// Browser bootstrap: render as soon as the module loads. In Node (tests)
// `document` is undefined, so this is a no-op there.
if (typeof document !== "undefined") {
  init().catch((err) => {
    console.error("Crypto Graveyard init failed:", err);
  });
}
