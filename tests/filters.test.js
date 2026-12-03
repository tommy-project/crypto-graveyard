// filters.test.js — unit tests for filter/sort/search (T7).
import test from "node:test";
import assert from "node:assert/strict";
import {
  filterByChain,
  filterByCause,
  sortEntries,
  searchEntries,
} from "../src/js/filters.js";

function vm(overrides = {}) {
  return {
    name: "Token",
    symbol: "TOK",
    chain: "solana",
    cause: "rug",
    contract: "contract-x",
    ripDate: "2026-01-01",
    display: { deathDropPct: 50 },
    ...overrides,
  };
}

const ENTRIES = [
  vm({ name: "Alpha", symbol: "ALP", chain: "solana", cause: "rug", ripDate: "2026-05-01", display: { deathDropPct: 99 } }),
  vm({ name: "Beta", symbol: "BET", chain: "base", cause: "abandoned", ripDate: "2026-02-01", display: { deathDropPct: 40 } }),
  vm({ name: "Gamma", symbol: "GAM", chain: "solana", cause: "-99", ripDate: "2026-07-01", display: { deathDropPct: 99.9 } }),
  vm({ name: "Delta", symbol: "DEL", chain: "base", cause: "liquidity-drained", ripDate: "2025-12-01", display: { deathDropPct: null } }),
  vm({ name: "Epsilon", symbol: "EPS", chain: "solana", cause: "rug", ripDate: "2026-03-01", display: { deathDropPct: 80 } }),
];

test("filterByChain: all returns everything; a chain returns only that chain", () => {
  assert.equal(filterByChain(ENTRIES, "all").length, 5);
  const sol = filterByChain(ENTRIES, "solana");
  assert.equal(sol.length, 3);
  for (const e of sol) assert.equal(e.chain, "solana");
  assert.equal(filterByChain(ENTRIES, "base").length, 2);
  assert.equal(filterByChain(ENTRIES, "polygon").length, 0);
});

test("filterByCause narrows by cause", () => {
  assert.equal(filterByCause(ENTRIES, "all").length, 5);
  const rugs = filterByCause(ENTRIES, "rug");
  assert.equal(rugs.length, 2);
  for (const e of rugs) assert.equal(e.cause, "rug");
  assert.equal(filterByCause(ENTRIES, "-99").length, 1);
  assert.equal(filterByCause(ENTRIES, "liquidity-drained").length, 1);
});

test("filterByCause and filterByChain compose", () => {
  const solRugs = filterByCause(filterByChain(ENTRIES, "solana"), "rug");
  assert.equal(solRugs.length, 2);
  assert.deepEqual(
    solRugs.map((e) => e.symbol),
    ["ALP", "EPS"]
  );
});

test("sortEntries rip-newest puts the latest ripDate first", () => {
  const sorted = sortEntries(ENTRIES, "rip-newest");
  assert.deepEqual(
    sorted.map((e) => e.ripDate),
    ["2026-07-01", "2026-05-01", "2026-03-01", "2026-02-01", "2025-12-01"]
  );
});

test("sortEntries rip-oldest puts the earliest ripDate first", () => {
  const sorted = sortEntries(ENTRIES, "rip-oldest");
  assert.deepEqual(
    sorted.map((e) => e.ripDate),
    ["2025-12-01", "2026-02-01", "2026-03-01", "2026-05-01", "2026-07-01"]
  );
});

test("sortEntries drop-biggest is descending by deathDropPct with nulls last", () => {
  const sorted = sortEntries(ENTRIES, "drop-biggest");
  const drops = sorted.map((e) => e.display.deathDropPct);
  assert.deepEqual(drops, [99.9, 99, 80, 40, null]);
});

test("sortEntries does not mutate the input", () => {
  const input = ENTRIES.slice();
  const before = input.map((e) => e.symbol).join(",");
  sortEntries(input, "rip-newest");
  assert.equal(input.map((e) => e.symbol).join(","), before);
});

test("sortEntries is stable for equal keys", () => {
  // Same ripDate and different symbols: order is deterministic (symbol asc).
  const input = [
    vm({ symbol: "CCC", ripDate: "2026-01-01" }),
    vm({ symbol: "AAA", ripDate: "2026-01-01" }),
    vm({ symbol: "BBB", ripDate: "2026-01-01" }),
  ];
  const sorted = sortEntries(input, "rip-newest");
  assert.deepEqual(
    sorted.map((e) => e.symbol),
    ["AAA", "BBB", "CCC"]
  );
  // Identical entries (even same symbol) keep their relative order.
  const twins = [
    vm({ symbol: "SAME", ripDate: "2026-01-01", contract: "one" }),
    vm({ symbol: "SAME", ripDate: "2026-01-01", contract: "two" }),
  ];
  const twinSorted = sortEntries(twins, "rip-oldest");
  assert.deepEqual(
    twinSorted.map((e) => e.contract),
    ["one", "two"]
  );
});

test("searchEntries matches name and symbol case-insensitively", () => {
  const byName = searchEntries(ENTRIES, "alpha");
  assert.equal(byName.length, 1);
  assert.equal(byName[0].symbol, "ALP");
  const bySymbol = searchEntries(ENTRIES, "gam");
  assert.equal(bySymbol.length, 1);
  assert.equal(bySymbol[0].symbol, "GAM");
  const bySymUpper = searchEntries(ENTRIES, "DEL");
  assert.equal(bySymUpper.length, 1);
  assert.equal(bySymUpper[0].chain, "base");
});

test("searchEntries: empty/blank query returns the input unchanged", () => {
  assert.equal(searchEntries(ENTRIES, "").length, 5);
  assert.equal(searchEntries(ENTRIES, "   ").length, 5);
});

test("searchEntries: no match returns an empty list (empty-state path)", () => {
  assert.equal(searchEntries(ENTRIES, "zzz-not-there").length, 0);
});

test("chain: filter + search + sort compose to the visible list", () => {
  let visible = filterByChain(ENTRIES, "solana");
  visible = searchEntries(visible, "a");
  visible = sortEntries(visible, "rip-newest");
  // solana entries: ALP (Alpha), GAM (Gamma), EPS (Epsilon); "a" matches
  // Alpha (name), Gamma (name contains 'a'), so:
  assert.equal(visible.length, 2);
  assert.deepEqual(
    visible.map((e) => e.symbol),
    ["GAM", "ALP"]
  );
});
