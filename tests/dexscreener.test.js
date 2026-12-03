// dexscreener.test.js — unit tests for the DexScreener client (T3) and the
// death classifier (T4), with a mocked global fetch.
import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchTokenPairs,
  searchDexScreener,
  refreshAllLive,
  classifyDeath,
} from "../src/js/dexscreener.js";
import { mockFetch, jsonResponse, makePair } from "./helpers.js";

const TOKEN_URL = "https://api.dexscreener.com/latest/dex/tokens/";
const SEARCH_URL = "https://api.dexscreener.com/latest/dex/search?q=";

test("fetchTokenPairs returns the deepest pair by liquidity.usd", async () => {
  const shallow = makePair({ liquidity: { usd: 100 }, url: "https://x/shallow" });
  const deep = makePair({ liquidity: { usd: 90000 }, url: "https://x/deep" });
  const mid = makePair({ liquidity: { usd: 5000 }, url: "https://x/mid" });
  const restore = mockFetch(() =>
    jsonResponse({ pairs: [shallow, deep, mid] })
  );
  try {
    const pair = await fetchTokenPairs("contract-a");
    assert.equal(pair.url, "https://x/deep");
  } finally {
    restore();
  }
});

test("fetchTokenPairs returns null when fetch throws", async () => {
  const restore = mockFetch(() => {
    throw new Error("network down");
  });
  try {
    assert.equal(await fetchTokenPairs("contract-a"), null);
  } finally {
    restore();
  }
});

test("fetchTokenPairs returns null when pairs is null", async () => {
  const restore = mockFetch(() => jsonResponse({ pairs: null }));
  try {
    assert.equal(await fetchTokenPairs("contract-a"), null);
  } finally {
    restore();
  }
});

test("fetchTokenPairs returns null for an empty pairs array", async () => {
  const restore = mockFetch(() => jsonResponse({ pairs: [] }));
  try {
    assert.equal(await fetchTokenPairs("contract-a"), null);
  } finally {
    restore();
  }
});

test("fetchTokenPairs returns null on a non-2xx response", async () => {
  const restore = mockFetch(() => jsonResponse({}, false, 500));
  try {
    assert.equal(await fetchTokenPairs("contract-a"), null);
  } finally {
    restore();
  }
});

test("fetchTokenPairs returns null on a JSON parse error", async () => {
  const restore = mockFetch(() => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new Error("bad json");
    },
  }));
  try {
    assert.equal(await fetchTokenPairs("contract-a"), null);
  } finally {
    restore();
  }
});

test("fetchTokenPairs returns null for an empty contract", async () => {
  let called = false;
  const restore = mockFetch(() => {
    called = true;
    return jsonResponse({ pairs: [] });
  });
  try {
    assert.equal(await fetchTokenPairs(""), null);
    assert.equal(called, false);
  } finally {
    restore();
  }
});

test("searchDexScreener returns the pairs array", async () => {
  const pairs = [makePair(), makePair({ url: "https://x/2" })];
  const restore = mockFetch((url) => {
    assert.ok(url.startsWith(SEARCH_URL));
    return jsonResponse({ pairs });
  });
  try {
    const result = await searchDexScreener("test token");
    assert.equal(result.length, 2);
    assert.equal(result[0].url, pairs[0].url);
  } finally {
    restore();
  }
});

test("searchDexScreener returns [] when unreachable, and for an empty query", async () => {
  const restore = mockFetch(() => {
    throw new Error("network down");
  });
  try {
    assert.deepEqual(await searchDexScreener("anything"), []);
  } finally {
    restore();
  }
  assert.deepEqual(await searchDexScreener(""), []);
});

test("refreshAllLive yields one live overlay per entry and never throws", async () => {
  const entries = [
    { contract: "a" },
    { contract: "b" },
    { contract: "c" },
  ];
  const restore = mockFetch((url) => {
    const contract = url.slice(TOKEN_URL.length);
    return jsonResponse({
      pairs: [
        makePair({
          priceUsd: contract === "b" ? 0.5 : 0.25,
          liquidity: { usd: 4200 },
          marketCap: 90000,
          url: `https://dexscreener.com/solana/${contract}`,
          priceChange: { h24: -12.5 },
        }),
      ],
    });
  });
  try {
    const live = await refreshAllLive(entries, 2);
    assert.equal(live.length, 3);
    for (const l of live) {
      assert.ok(l && typeof l === "object");
      assert.equal(l.liquidityUsd, 4200);
      assert.equal(l.dexScreenerUrl.startsWith("https://dexscreener.com/"), true);
    }
    assert.equal(live[1].priceUsd, 0.5);
    assert.equal(live[0].priceUsd, 0.25);
  } finally {
    restore();
  }
});

test("refreshAllLive yields all nulls when every fetch fails", async () => {
  const restore = mockFetch(() => {
    throw new Error("api blocked");
  });
  try {
    const live = await refreshAllLive(
      [{ contract: "a" }, { contract: "b" }, { contract: "c" }, { contract: "d" }],
      4
    );
    assert.equal(live.length, 4);
    for (const l of live) assert.equal(l, null);
  } finally {
    restore();
  }
});

test("refreshAllLive tolerates a non-array entries argument", async () => {
  const restore = mockFetch(() => jsonResponse({ pairs: [] }));
  try {
    const live = await refreshAllLive(null, 4);
    assert.deepEqual(live, []);
  } finally {
    restore();
  }
});

// ---------------------------------------------------------------------------
// classifyDeath (T4 acceptance cases)
// ---------------------------------------------------------------------------

test("classifyDeath: liq $50 -> dead / liquidity-drained", () => {
  const r = classifyDeath({ liquidityUsd: 50, priceUsd: 0.001, priceChange: { h24: -10 } });
  assert.equal(r.dead, true);
  assert.equal(r.reason, "liquidity-drained");
});

test("classifyDeath: liq $500, +50% -> alive", () => {
  const r = classifyDeath({ liquidityUsd: 500, priceUsd: 0.001, priceChange: { h24: 50 } });
  assert.equal(r.dead, false);
  assert.equal(r.reason, "alive");
  // a positive 24h change clamps to a 0 drop, never negative
  assert.equal(r.dropPct, 0);
});

test("classifyDeath: liq $500, drop 99.5% -> dead / -99", () => {
  const r = classifyDeath({ liquidityUsd: 500, priceUsd: 0.001, priceChange: { h24: -99.5 } });
  assert.equal(r.dead, true);
  assert.equal(r.reason, "-99");
  assert.equal(r.dropPct, 99.5);
});

test("classifyDeath: liq $500, drop 80% -> alive", () => {
  const r = classifyDeath({ liquidityUsd: 500, priceUsd: 0.001, priceChange: { h24: -80 } });
  assert.equal(r.dead, false);
  assert.equal(r.reason, "alive");
  assert.equal(r.dropPct, 80);
});

test("classifyDeath: ATH-based drop (current/ath)", () => {
  // ath 1, current 0.002 -> 99.8% drop -> dead
  const r = classifyDeath({ liquidityUsd: 5000, priceUsd: 0.002 }, 1, 0.002);
  assert.equal(r.dead, true);
  assert.equal(r.reason, "-99");
  assert.equal(r.dropPct, 99.8);
});

test("classifyDeath: ATH-based moderate drop -> alive", () => {
  const r = classifyDeath({ liquidityUsd: 5000, priceUsd: 0.5 }, 1, 0.5);
  assert.equal(r.dead, false);
  assert.equal(r.reason, "alive");
  assert.equal(r.dropPct, 50);
});

test("classifyDeath: null-ish inputs never crash and never yield NaN", () => {
  const cases = [
    classifyDeath(null),
    classifyDeath(undefined),
    classifyDeath({}),
    classifyDeath({ liquidityUsd: NaN, priceChange: { h24: NaN } }),
    classifyDeath({ liquidityUsd: 50 }, 1, NaN),
  ];
  for (const r of cases) {
    assert.ok(r && typeof r === "object");
    assert.ok(typeof r.dead === "boolean");
    assert.ok(
      r.dropPct === null || (typeof r.dropPct === "number" && Number.isFinite(r.dropPct)),
      "dropPct is null or a finite number"
    );
  }
  // missing liquidity alone is not dead (nothing finite below 100)
  assert.equal(classifyDeath({}).dead, false);
});

test("classifyDeath: a drop below -100% (from h24) clamps to 100", () => {
  const r = classifyDeath({ liquidityUsd: 1000, priceChange: { h24: -150 } });
  assert.equal(r.dropPct, 100);
  assert.equal(r.dead, true);
});
