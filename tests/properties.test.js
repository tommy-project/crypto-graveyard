// properties.test.js — T11 property-based tests (fast-check). Three groups:
//   1. Death classification invariants over arbitrary live numbers.
//   2. Filter/sort invariants over arbitrary token arrays.
//   3. API-blocked fallback: arbitrary subsets of failing live fetches still
//      render the full graveyard from snapshots.
// Base data is the real 15-tombstone registry (>= 12 tombstones exercised).

import test from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";

import { classifyDeath, refreshAllLive } from "../src/js/dexscreener.js";
import { mergeLive } from "../src/js/app.js";
import { filterByChain, filterByCause, sortEntries } from "../src/js/filters.js";
import { readRegistry, mockFetch, jsonResponse, networkError, makePair } from "./helpers.js";

const RUNS = 100;
const TOKEN_URL_PREFIX = "https://api.dexscreener.com/latest/dex/tokens/";

const registry = readRegistry();
const registryVMs = registry.map((entry) => mergeLive(entry, null));

// ---------------------------------------------------------------------------
// Shared arbitraries
// ---------------------------------------------------------------------------

// A numeric-or-missing value, including the edge cases: NaN, +/-Infinity,
// negative, zero, -0, null, undefined, subnormal/decimal and huge magnitudes.
const numericArb = fc.oneof(
  fc.double({ min: -1e12, max: 1e12, noNaN: true, next: true }),
  fc.double({ min: 5e-324, max: 1e-3, noNaN: true, next: true }), // subnormal..milli
  fc.constant(NaN),
  fc.constant(Infinity),
  fc.constant(-Infinity),
  fc.constant(0),
  fc.constant(-0),
  fc.constant(null),
  fc.constant(undefined)
);

// ---------------------------------------------------------------------------
// Group 1 — death classification
// ---------------------------------------------------------------------------

const pairArb = fc.record({
  liquidityUsd: numericArb,
  priceUsd: numericArb,
  priceChange: fc.record({
    h24: numericArb,
  }),
});

const isFiniteNumber = (v) => typeof v === "number" && Number.isFinite(v);

// Independent oracle for the expected classification, written from the
// documented semantics (not by copying the implementation's code path).
function expectedDeath(pair, ath, current) {
  const liqRaw = pair.liquidityUsd;
  const liquidityLow = isFiniteNumber(liqRaw) && liqRaw < 100;

  const curArg = isFiniteNumber(current) ? current : null;
  const pairPrice = isFiniteNumber(pair.priceUsd) ? pair.priceUsd : null;

  let dropPct = null;
  if (isFiniteNumber(ath) && ath > 0) {
    const cur = curArg != null ? curArg : pairPrice;
    if (cur != null && cur >= 0) {
      const drop = (1 - cur / ath) * 100;
      if (Number.isFinite(drop)) dropPct = Math.min(100, Math.max(0, drop));
    }
  } else {
    const h24 = pair.priceChange ? pair.priceChange.h24 : undefined;
    if (isFiniteNumber(h24)) dropPct = Math.min(100, Math.max(0, -h24));
  }

  const dropDead = dropPct != null && dropPct >= 99;
  const dead = liquidityLow || dropDead;
  const reason = liquidityLow ? "liquidity-drained" : dropDead ? "-99" : "alive";
  return { dead, reason, dropPct };
}

const classifyArb = fc.record({
  pair: pairArb,
  ath: numericArb,
  current: numericArb,
});

test("property: classifyDeath dropPct is null or in [0,100], never NaN", () => {
  fc.assert(
    fc.property(classifyArb, ({ pair, ath, current }) => {
      const r = classifyDeath(pair, ath, current);
      if (r.dropPct === null) return true;
      assert.equal(typeof r.dropPct, "number");
      assert.ok(!Number.isNaN(r.dropPct), `dropPct is NaN: ${r.dropPct}`);
      assert.ok(r.dropPct >= 0 && r.dropPct <= 100, `dropPct out of range: ${r.dropPct}`);
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: classifyDeath dead <=> low liquidity or >=99 drop, reason matches", () => {
  fc.assert(
    fc.property(classifyArb, ({ pair, ath, current }) => {
      const r = classifyDeath(pair, ath, current);
      const expected = expectedDeath(pair, ath, current);

      // dead exactly when (finite liquidityUsd < 100) OR (dropPct >= 99)
      const liquidityLow = isFiniteNumber(pair.liquidityUsd) && pair.liquidityUsd < 100;
      const dropDead = r.dropPct != null && r.dropPct >= 99;
      assert.equal(r.dead, liquidityLow || dropDead, `dead mismatch: ${JSON.stringify(r)}`);

      // reason matches the documented mapping
      assert.equal(r.reason, expected.reason, `reason mismatch: ${JSON.stringify(r)}`);

      // full agreement with the independent oracle
      assert.deepEqual(r, expected);
      return true;
    }),
    { numRuns: RUNS }
  );
});

// ---------------------------------------------------------------------------
// Group 2 — sort/filter invariants
// ---------------------------------------------------------------------------

const chainArb = fc.constantFrom("all", "solana", "base");
const causeArb = fc.constantFrom("all", "rug", "abandoned", "-99", "liquidity-drained");
// Valid sort keys, read from filters.js's sortEntries/comparePrimary.
const SORT_KEYS = ["rip-newest", "rip-oldest", "drop-biggest"];

const isoDateArb = fc
  .date({ min: new Date("2020-01-01"), max: new Date("2026-12-31"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

const dropArb = fc.option(
  fc.double({ min: -10, max: 110, noNaN: true, next: true }),
  { nil: null }
);

const generatedEntryArb = fc.record({
  id: fc.string({ maxLength: 12 }),
  name: fc.string({ maxLength: 12 }),
  symbol: fc.string({ maxLength: 6 }),
  chain: fc.constantFrom("solana", "base"),
  contract: fc.string({ maxLength: 12 }),
  cause: fc.constantFrom("rug", "abandoned", "-99", "liquidity-drained"),
  ripDate: fc.option(isoDateArb, { nil: null }),
  deathDropPct: dropArb,
  athPriceUsd: fc.option(
    fc.double({ min: 5e-324, max: 1000, noNaN: true, next: true }),
    { nil: null }
  ),
  snapshot: fc.record({
    priceUsd: fc.option(fc.double({ min: 0, max: 10, noNaN: true, next: true }), { nil: null }),
    liquidityUsd: fc.option(fc.double({ min: 0, max: 50000, noNaN: true }), { nil: null }),
    marketCapUsd: fc.option(fc.double({ min: 0, max: 1e8, noNaN: true }), { nil: null }),
  }),
});

// The full list under test: the real 15-entry registry (as view models via
// mergeLive) plus generated tombstones. Entry objects keep their identity
// through filter/sort (both return the same references), so permutation and
// subset checks can compare by reference.
const listArb = fc
  .array(generatedEntryArb, { maxLength: 20 })
  .map((gens) => [
    ...registryVMs,
    ...gens.map((entry) => mergeLive(entry, null)),
  ]);

const chainOf = fc.constantFrom("solana", "base");
const causeOf = fc.constantFrom("rug", "abandoned", "-99", "liquidity-drained");

function refMultisetEqual(a, b) {
  if (a.length !== b.length) return false;
  const remaining = [...b];
  for (const x of a) {
    const i = remaining.findIndex((y) => y === x);
    if (i === -1) return false;
    remaining.splice(i, 1);
  }
  return remaining.length === 0;
}

test("property: filterByChain is idempotent and returns a subset of the input", () => {
  fc.assert(
    fc.property(listArb, chainOf, (list, chain) => {
      const once = filterByChain(list, chain);
      const twice = filterByChain(once, chain);
      assert.deepEqual(twice, once, "not idempotent");
      assert.ok(once.length <= list.length, "not a subset (longer than input)");
      for (const e of once) {
        assert.ok(list.includes(e), "output element not present in input");
      }
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: filterByCause is idempotent and returns a subset of the input", () => {
  fc.assert(
    fc.property(listArb, causeOf, (list, cause) => {
      const once = filterByCause(list, cause);
      const twice = filterByCause(once, cause);
      assert.deepEqual(twice, once, "not idempotent");
      assert.ok(once.length <= list.length, "not a subset (longer than input)");
      for (const e of once) {
        assert.ok(list.includes(e), "output element not present in input");
      }
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: sortEntries is a permutation (no loss, no duplicates) for every valid key", () => {
  fc.assert(
    fc.property(listArb, fc.constantFrom(...SORT_KEYS), (list, key) => {
      const out = sortEntries(list, key);
      // Same entries, no loss, no duplicates: reference multiset equal.
      assert.ok(refMultisetEqual(out, list), `not a permutation for ${key}`);
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: sorting twice gives the same order", () => {
  fc.assert(
    fc.property(listArb, fc.constantFrom(...SORT_KEYS), (list, key) => {
      const once = sortEntries(list, key);
      const twice = sortEntries(once, key);
      assert.deepEqual(twice, once, `unstable double sort for ${key}`);
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: sort by RIP date is monotonic in ripDate (both directions)", () => {
  fc.assert(
    fc.property(listArb, (list) => {
      const key = (e) => (e.ripDate == null ? "" : String(e.ripDate));
      const newest = sortEntries(list, "rip-newest");
      for (let i = 1; i < newest.length; i++) {
        assert.ok(
          key(newest[i - 1]) >= key(newest[i]),
          `rip-newest not monotonic at ${i}: ${key(newest[i - 1])} < ${key(newest[i])}`
        );
      }
      const oldest = sortEntries(list, "rip-oldest");
      for (let i = 1; i < oldest.length; i++) {
        assert.ok(
          key(oldest[i - 1]) <= key(oldest[i]),
          `rip-oldest not monotonic at ${i}: ${key(oldest[i - 1])} > ${key(oldest[i])}`
        );
      }
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: sort by death drop is monotonic (descending, nulls last)", () => {
  fc.assert(
    fc.property(listArb, (list) => {
      const out = sortEntries(list, "drop-biggest");
      let i = 0;
      // Finite prefix: non-increasing.
      while (i < out.length) {
        const d = out[i].display ? out[i].display.deathDropPct : undefined;
        if (!isFiniteNumber(d)) break;
        if (i > 0) {
          const prev = out[i - 1].display.deathDropPct;
          assert.ok(
            d <= prev + 1e-9,
            `drop-biggest not monotonic at ${i}: ${d} > ${prev}`
          );
        }
        i++;
      }
      // Every remaining entry must be the null-ish tail (missing drop last).
      for (let j = i; j < out.length; j++) {
        const d = out[j].display ? out[j].display.deathDropPct : undefined;
        assert.ok(!isFiniteNumber(d), `finite drop after the null tail at ${j}`);
      }
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: chaining filter then sort never loses or duplicates entries", () => {
  fc.assert(
    fc.property(listArb, chainOf, causeOf, fc.constantFrom(...SORT_KEYS), (list, chain, cause, key) => {
      const filtered = filterByCause(filterByChain(list, chain), cause);
      const sorted = sortEntries(filtered, key);
      assert.equal(sorted.length, filtered.length, "entries lost/duplicated by sort after filter");
      assert.ok(refMultisetEqual(sorted, filtered), "sort after filter is not a permutation");
      assert.ok(
        sorted.length <= list.length,
        "chained pipeline produced more entries than the input"
      );
      return true;
    }),
    { numRuns: RUNS }
  );
});

// ---------------------------------------------------------------------------
// Group 3 — API-blocked fallback
// ---------------------------------------------------------------------------

async function buildViewWithFailures(failingContracts) {
  const failing = new Set(failingContracts);
  const restore = mockFetch((url) => {
    if (url.startsWith(TOKEN_URL_PREFIX)) {
      const contract = decodeURIComponent(url.slice(TOKEN_URL_PREFIX.length));
      if (failing.has(contract)) return networkError();
      const pair = makePair({
        baseToken: { address: contract, name: "Live Token", symbol: "LIVE" },
        priceUsd: 0.0456,
        liquidity: { usd: 42000, base: 0, quote: 0 },
        marketCap: 900000,
      });
      return jsonResponse({ pairs: [pair] });
    }
    return jsonResponse({ pairs: [] });
  });
  try {
    const live = await refreshAllLive(registry);
    return registry.map((entry, i) => mergeLive(entry, live[i]));
  } finally {
    restore();
  }
}

const failingSubsetArb = fc
  .uniqueArray(fc.nat(registry.length - 1), { maxLength: registry.length })
  .map((indices) => indices.map((i) => registry[i].contract));

test("property: arbitrary subsets of failed live fetches still yield the full graveyard", async () => {
  await fc.assert(
    fc.asyncProperty(failingSubsetArb, async (failingContracts) => {
      const failing = new Set(failingContracts);
      const view = await buildViewWithFailures(failingContracts);

      // The list length always equals the registry length (15 tombstones).
      assert.equal(view.length, registry.length);
      assert.ok(registry.length >= 12, "registry must exercise >= 12 tombstones");

      // Every entry has a non-null display price.
      for (const vm of view) {
        assert.ok(vm.display, "missing display block");
        assert.ok(
          vm.display.priceUsd != null,
          `null display.priceUsd for ${vm.id || vm.contract}`
        );
      }

      // Failed fetches fall back to the snapshot; the rest may be live.
      registry.forEach((entry, i) => {
        const vm = view[i];
        assert.ok(
          vm.display.dataSource === "live" || vm.display.dataSource === "snapshot",
          `bad dataSource: ${vm.display.dataSource}`
        );
        if (failing.has(entry.contract)) {
          assert.equal(
            vm.display.dataSource,
            "snapshot",
            `failed fetch for ${entry.contract} did not fall back to the snapshot`
          );
        }
      });
      return true;
    }),
    { numRuns: RUNS }
  );
});

test("property: all live fetches failing renders the full graveyard from snapshots", async () => {
  await fc.assert(
    fc.asyncProperty(failingSubsetArb, async (ignored) => {
      // All contracts fail.
      const view = await buildViewWithFailures(registry.map((e) => e.contract));
      assert.equal(view.length, registry.length);
      for (let i = 0; i < registry.length; i++) {
        const vm = view[i];
        assert.ok(vm.display.priceUsd != null, "null display.priceUsd in the all-failing case");
        assert.equal(
          vm.display.dataSource,
          "snapshot",
          "all-failing case must render entirely from snapshots"
        );
        assert.equal(vm.display.dexScreenerUrl, null, "snapshot mode has no live link");
      }
      return true;
    }),
    { numRuns: RUNS }
  );
});
