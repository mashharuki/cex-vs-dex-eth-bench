import { describe, expect, it } from "vitest";
import { applyTakerFee, simulateMarketBuy } from "../src/lib/orderbook.js";

describe("simulateMarketBuy", () => {
  it("1段目で足りるときは最良売り気配で約定する", () => {
    const r = simulateMarketBuy(
      [
        [3000, 1],
        [3001, 1],
      ],
      1000,
    );
    expect(r.avgPrice).toBeCloseTo(3000);
    expect(r.filledBase).toBeCloseTo(1000 / 3000);
    expect(r.slippageBps).toBeCloseTo(0);
    expect(r.levelsConsumed).toBe(1);
    expect(r.fullyFilled).toBe(true);
  });

  it("複数段を食べると平均価格が上がる", () => {
    // 1段目 3000 × 0.1 = 300 USDC、残り 700 USDC を 3010 で買う
    const r = simulateMarketBuy(
      [
        [3000, 0.1],
        [3010, 10],
      ],
      1000,
    );
    const expectedBase = 0.1 + 700 / 3010;
    expect(r.filledBase).toBeCloseTo(expectedBase, 12);
    expect(r.avgPrice).toBeCloseTo(1000 / expectedBase, 8);
    expect(r.slippageBps).toBeGreaterThan(0);
    expect(r.levelsConsumed).toBe(2);
  });

  it("板が足りないときは fullyFilled が false になる", () => {
    const r = simulateMarketBuy([[3000, 0.1]], 1000);
    expect(r.fullyFilled).toBe(false);
    expect(r.spentQuote).toBeCloseTo(300);
  });

  it("空の板はエラーにする", () => {
    expect(() => simulateMarketBuy([], 1000)).toThrow();
  });
});

describe("applyTakerFee", () => {
  it("10bps なら 0.1% 減る", () => {
    expect(applyTakerFee(1, 10)).toBeCloseTo(0.999);
  });
});
