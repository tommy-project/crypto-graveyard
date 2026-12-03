// app.test.js — unit tests for the registry loader and mergeLive (T2), plus
// the blocking-the-API fallback (T11 AC: snapshots fully render the graveyard).
import test from "node:test";
import assert from "node:assert/strict";
import { loadRegistry, mergeLive } from "../src/js/app.js";
import { readRegistry, readRegistryText, mockFetch, jsonResponse, networkError } from "./helpers.js";

const REQUIRED_FIELDS = [
  "id",
  "name",
  "symbol",
  "chain",
  "contract",
  "cause",
  "ripDate",
  "epitaph",
  "sourceUrl",
  "snapshot",
];

test("loadRegistry returns the 15-entry registry via fetch", async () => {
  const restore = mockFetch(() => jsonResponse(JSON.parse(readRegistryText())));
  try {
    const entries = await loadRegistry("./src/data/graveyard.json");
    assert.equal(entries.length, 15);
  } finally {
    restore();
  }
});

test("loadRegistry throws on a non-2xx response", async () => {
  const restore = mockFetch(() => jsonResponse(null, false, 404));
  try {
    await assert.rejects(loadRegistry("./src/data/graveyard.json"));
  } finally {
    restore();
  }
});

test("loadRegistry returns [] for a non-array body", async () => {
  const restore = mockFetch(() => jsonResponse({ not: "an array" }));
  try {
    const entries = await loadRegistry();
    assert.deepEqual(entries, []);
  } finally {
    restore();
  }
});

test("registry data: 15 entries, unique contracts, all required fields, all solana", () => {
  const entries = readRegistry();
  assert.equal(entries.length, 15);
  const contracts = new Set();
  for (const e of entries) {
    assert.ok(e.contract, `entry ${e.id} has a contract`);
    contracts.add(e.contract);
    for (const f of REQUIRED_FIELDS) {
      assert.ok(f in e, `entry ${e.id} missing field ${f}`);
    }
    assert.equal(e.chain, "solana");
    assert.ok(e.snapshot && typeof e.snapshot === "object");
    assert.ok(typeof e.snapshot.priceUsd === "number");
    assert.ok(typeof e.snapshot.liquidityUsd === "number");
    assert.ok(typeof e.snapshot.marketCapUsd === "number");
  }
  assert.equal(contracts.size, 15, "contracts are unique");
});

test("mergeLive with null live -> snapshot values, dataSource snapshot, no URL", () => {
  const entry = readRegistry()[1]; // FIONA, snapshot price 0.00001899
  const vm = mergeLive(entry, null);
  assert.equal(vm.display.priceUsd, entry.snapshot.priceUsd);
  assert.equal(vm.display.liquidityUsd, entry.snapshot.liquidityUsd);
  assert.equal(vm.display.marketCapUsd, entry.snapshot.marketCapUsd);
  assert.equal(vm.display.dataSource, "snapshot");
  assert.equal(vm.display.dexScreenerUrl, null);
  // registry fields survive the merge
  assert.equal(vm.contract, entry.contract);
  assert.equal(vm.symbol, entry.symbol);
});

test("mergeLive with live -> live values, dataSource live, URL present", () => {
  const entry = readRegistry()[1];
  const live = {
    priceUsd: 0.0000042,
    liquidityUsd: 990,
    marketCapUsd: 42000,
    priceChangeH24: -72.5,
    pairCreatedAt: 1732000000000,
    dexScreenerUrl: "https://dexscreener.com/solana/pair-xyz",
  };
  const vm = mergeLive(entry, live);
  assert.equal(vm.display.priceUsd, 0.0000042);
  assert.equal(vm.display.liquidityUsd, 990);
  assert.equal(vm.display.marketCapUsd, 42000);
  assert.equal(vm.display.dataSource, "live");
  assert.equal(vm.display.dexScreenerUrl, live.dexScreenerUrl);
});

test("mergeLive: registry deathDropPct (100) is inherited when present", () => {
  const meme = readRegistry()[0]; // $MEME, deathDropPct: 100
  const vm = mergeLive(meme, null);
  assert.equal(vm.display.deathDropPct, 100);
});

test("mergeLive: drop derived from ATH + current when deathDropPct missing", () => {
  const entry = {
    contract: "x".repeat(32),
    symbol: "DER",
    snapshot: { priceUsd: 0.01, liquidityUsd: 10, marketCapUsd: 1000 },
    athPriceUsd: 1,
  };
  const vm = mergeLive(entry, null);
  // snapshot price 0.01 vs ATH 1 -> 99% drop
  assert.equal(vm.display.deathDropPct, 99);
});

test("AC: blocking the API entirely still yields a full snapshot view-model list", async () => {
  // Simulate: registry loads fine (local), then every live fetch fails.
  const registryText = readRegistryText();
  const entries = readRegistry();
  let phase = "registry";
  const restore = mockFetch(() => {
    if (phase === "registry") return jsonResponse(JSON.parse(registryText));
    throw new Error("api unreachable");
  });
  try {
    const loaded = await loadRegistry();
    assert.equal(loaded.length, 15);
    phase = "live";
    // Simulate a refresh where all fetches fail. refreshAllLive never throws
    // and yields null per entry; mergeLive then falls back to snapshots.
    const { refreshAllLive } = await import("../src/js/dexscreener.js");
    const live = await refreshAllLive(loaded, 4);
    assert.equal(live.length, 15);
    for (const l of live) assert.equal(l, null);
    const vms = loaded.map((e, i) => mergeLive(e, live[i]));
    assert.equal(vms.length, 15); // >= 12 tombstones exercised
    for (const vm of vms) {
      assert.notEqual(vm.display.priceUsd, null);
      assert.notEqual(vm.display.priceUsd, undefined);
      assert.equal(vm.display.dataSource, "snapshot");
    }
  } finally {
    restore();
  }
});
