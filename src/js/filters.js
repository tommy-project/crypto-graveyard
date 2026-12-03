// filters.js — chain/cause filters, sort, and search (design §3.3, T7).
// All controls are plain <select>/<input>, keyboard accessible. Pure
// functions over arrays so they compose and are easy to test/property-check.

/**
 * Filter entries by chain ("all" | "solana" | "base").
 * @param {Array} entries
 * @param {string} chain
 * @returns {Array}
 */
export function filterByChain(entries, chain) {
  if (chain === "all") return entries;
  return entries.filter((e) => e.chain === chain);
}

/**
 * Filter entries by cause ("all" | "rug" | "abandoned" | "-99" | "liquidity-drained").
 * @param {Array} entries
 * @param {string} cause
 * @returns {Array}
 */
export function filterByCause(entries, cause) {
  if (cause === "all") return entries;
  return entries.filter((e) => e.cause === cause);
}

/**
 * Compare two values as strings, ascending. null/undefined sort as the empty
 * string (first), so a missing value is total/deterministic rather than NaN.
 * @param {*} a
 * @param {*} b
 * @returns {number}
 */
function cmpStrings(a, b) {
  const sa = a == null ? "" : String(a);
  const sb = b == null ? "" : String(b);
  if (sa < sb) return -1;
  if (sa > sb) return 1;
  return 0;
}

/**
 * Compare two death-drop percentages for descending order with nulls last.
 * Non-finite/missing values sort after every real number.
 * @param {*} a
 * @param {*} b
 * @returns {number}
 */
function cmpDropDesc(a, b) {
  const aNull = typeof a !== "number" || !Number.isFinite(a);
  const bNull = typeof b !== "number" || !Number.isFinite(b);
  if (aNull && bNull) return 0;
  if (aNull) return 1; // a missing -> a goes last
  if (bNull) return -1; // b missing -> b goes last
  if (a > b) return -1; // descending: bigger first
  if (a < b) return 1;
  return 0;
}

/**
 * Primary comparator for a sort key. Returns <0, 0, or >0.
 * @param {object} a
 * @param {object} b
 * @param {string} sortKey
 * @returns {number}
 */
function comparePrimary(a, b, sortKey) {
  const ae = a && typeof a === "object" ? a : {};
  const be = b && typeof b === "object" ? b : {};
  switch (sortKey) {
    case "rip-newest":
      return cmpStrings(be.ripDate, ae.ripDate); // descending
    case "rip-oldest":
      return cmpStrings(ae.ripDate, be.ripDate); // ascending
    case "drop-biggest": {
      const ad = ae.display && ae.display.deathDropPct;
      const bd = be.display && be.display.deathDropPct;
      return cmpDropDesc(ad, bd);
    }
    default:
      return 0; // unknown sort key -> stable (keep input order)
  }
}

/**
 * Sort entries: "rip-newest" | "rip-oldest" | "drop-biggest".
 * Returns a NEW array; the input is never mutated. The comparator is a strict
 * total order — primary key -> symbol ascending -> original index — so the
 * result is stable and deterministic for any input.
 * @param {Array} entries
 * @param {string} sortKey
 * @returns {Array}
 */
export function sortEntries(entries, sortKey) {
  const list = Array.isArray(entries) ? entries.slice() : [];
  // Decorate with the original index so the final tiebreak is total.
  const decorated = list.map((entry, i) => ({ entry, i }));
  decorated.sort((a, b) => {
    const primary = comparePrimary(a.entry, b.entry, sortKey);
    if (primary !== 0) return primary;
    const bySymbol = cmpStrings(a.entry && a.entry.symbol, b.entry && b.entry.symbol);
    if (bySymbol !== 0) return bySymbol;
    return a.i - b.i; // total tiebreak: original index
  });
  return decorated.map((d) => d.entry);
}

/**
 * Search entries by name/symbol substring. (Address-input handling that
 * hits DexScreener live is wired in app.js per design §3.3.)
 * @param {Array} entries
 * @param {string} query
 * @returns {Array}
 */
export function searchEntries(entries, query) {
  if (!query) return entries;
  const q = query.trim().toLowerCase();
  return entries.filter(
    (e) =>
      (e.name && e.name.toLowerCase().includes(q)) ||
      (e.symbol && e.symbol.toLowerCase().includes(q))
  );
}
