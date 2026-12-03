// helpers.js — shared test utilities (not a test file; node --test ignores it).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Read the real registry JSON shipped in the repo. */
export function readRegistry() {
  return JSON.parse(
    readFileSync(path.join(repoRoot, "src", "data", "graveyard.json"), "utf8")
  );
}

/** Read the raw registry JSON text (for mocking fetch responses). */
export function readRegistryText() {
  return readFileSync(path.join(repoRoot, "src", "data", "graveyard.json"), "utf8");
}

/**
 * Install a mocked global fetch. `handler(url)` returns a Response-like
 * {ok, status, json()} or throws (network error). Returns a restore() that
 * reinstates the original fetch.
 */
export function mockFetch(handler) {
  const original = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    const u = typeof url === "string" ? url : String(url && url.url ? url.url : url);
    const r = handler(u);
    if (r instanceof Error || r && r.__throw) throw r;
    return r;
  };
  return () => {
    globalThis.fetch = original;
  };
}

/** A minimal Response-like object. */
export function jsonResponse(body, ok = true, status = 200) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

/** A Response-like that always fails as a network error. */
export function networkError() {
  const err = new Error("network down");
  err.__throw = true;
  return err;
}

/** Build a raw DexScreener pair. */
export function makePair(overrides = {}) {
  return {
    chainId: "solana",
    dexId: "raydium",
    url: "https://dexscreener.com/solana/pair1",
    pairAddress: "pair-address-1",
    baseToken: { address: "contract-1", name: "Test Token", symbol: "TST" },
    quoteToken: { symbol: "SOL" },
    priceUsd: 0.0123,
    priceChange: { h24: -5.2, h1: 0, h6: -1 },
    liquidity: { usd: 1500, base: 0, quote: 0 },
    marketCap: 250000,
    pairCreatedAt: 1730000000000,
    ...overrides,
  };
}

/**
 * Seeded PRNG (mulberry32) for deterministic randomized cases when a
 * standalone runner is needed without fast-check.
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
