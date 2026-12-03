// stats.test.js — unit tests for the stats bar tiles (T9).
import test from "node:test";
import assert from "node:assert/strict";
import { computeStats } from "../src/js/stats.js";
import { mergeLive } from "../src/js/app.js";
import { readRegistry } from "./helpers.js";

function vm(overrides = {}) {
  return {
    symbol: "TOK",
    ripDate: "2026-01-01",
    display: { marketCapUsd: 1000, deathDropPct: 50 },
    ...overrides,
  };
}

test("computeStats on the real snapshot view models: 15 buried, correct tiles", () => {
  const entries = readRegistry();
  const vms = entries.map((e) => mergeLive(e, null));
  const stats = computeStats(vms);

  assert.equal(stats.totalBuried, 15); // matches registry length (no session burials)
  // sum of snapshot mcap
  const expectedMcap = entries.reduce((s, e) => s + (e.snapshot.marketCapUsd || 0), 0);
  assert.equal(stats.totalMarketCapLost, expectedMcap);
  assert.ok(expectedMcap > 0);
  // the max ripDate in the registry
  assert.equal(stats.mostRecentRip, "2026-11-20");
  // the biggest death drop: $MEME has the curated 100
  assert.ok(stats.biggestDeathDrop, "a biggest-drop view model exists");
  assert.equal(stats.biggestDeathDrop.symbol, "$MEME");
  assert.equal(stats.biggestDeathDrop.display.deathDropPct, 100);
});

test("computeStats: total buried counts session burials too", () => {
  const vms = readRegistry().map((e) => mergeLive(e, null));
  const session = mergeLive(
    {
      name: "Session Token",
      symbol: "SESS",
      chain: "solana",
      contract: "c".repeat(32),
      cause: "rug",
      ripDate: "2026-12-01",
      snapshot: { priceUsd: 0.00001, liquidityUsd: 5, marketCapUsd: 10000 },
      deathDropPct: 100,
    },
    null
  );
  session.sessionBuried = true;
  const stats = computeStats([...vms, session]);
  assert.equal(stats.totalBuried, 16);
  assert.equal(stats.mostRecentRip, "2026-12-01"); // the session burial is newest
  assert.equal(stats.biggestDeathDrop.symbol, "$MEME"); // tie at 100, first wins
});

test("computeStats: an empty list yields zeroed tiles", () => {
  const stats = computeStats([]);
  assert.equal(stats.totalBuried, 0);
  assert.equal(stats.totalMarketCapLost, 0);
  assert.equal(stats.mostRecentRip, null);
  assert.equal(stats.biggestDeathDrop, null);
});

test("computeStats: non-finite/null mcap and drops contribute nothing", () => {
  const stats = computeStats([
    vm({ display: { marketCapUsd: null, deathDropPct: null } }),
    vm({ display: { marketCapUsd: NaN, deathDropPct: NaN } }),
    vm({ display: { marketCapUsd: 500, deathDropPct: 10 } }),
  ]);
  assert.equal(stats.totalBuried, 3);
  assert.equal(stats.totalMarketCapLost, 500);
  assert.equal(stats.biggestDeathDrop.display.deathDropPct, 10);
});

test("computeStats: null / non-array inputs are tolerated", () => {
  assert.equal(computeStats(null).totalBuried, 0);
  assert.equal(computeStats(undefined).totalBuried, 0);
  // null/undefined entries inside the list are skipped
  const stats = computeStats([null, vm(), undefined]);
  assert.equal(stats.totalBuried, 3); // length, not filtered
  assert.equal(stats.totalMarketCapLost, 1000);
});

test("computeStats: drop-biggest sort agrees with the biggest-drop tile", async () => {
  const vms = [
    vm({ symbol: "A", display: { deathDropPct: 30 } }),
    vm({ symbol: "B", display: { deathDropPct: 95 } }),
    vm({ symbol: "C", display: { deathDropPct: 60 } }),
  ];
  const { sortEntries } = await import("../src/js/filters.js");
  const sorted = sortEntries(vms, "drop-biggest");
  const stats = computeStats(vms);
  assert.equal(sorted[0].symbol, stats.biggestDeathDrop.symbol);
  assert.equal(sorted[0].symbol, "B");
});
