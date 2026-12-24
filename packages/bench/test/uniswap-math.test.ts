import { describe, expect, it } from "vitest";
import { diffBps, priceToken1PerToken0 } from "../src/lib/uniswap-math.js";

describe("priceToken1PerToken0", () => {
  it("WETH(18桁)/USDC(6桁) の sqrtPriceX96 から USDC/ETH を復元できる", () => {
    // 価格 3000 USDC/ETH のとき、生の比率は 3000 * 10^6 / 10^18 = 3e-9
    const rawRatio = 3000 * 10 ** (6 - 18);
    const sqrtPriceX96 = BigInt(Math.round(Math.sqrt(rawRatio) * 2 ** 96));
    expect(priceToken1PerToken0(sqrtPriceX96, 18, 6)).toBeCloseTo(3000, 6);
  });
});

describe("diffBps", () => {
  it("1% 高ければ 100bps", () => {
    expect(diffBps(101, 100)).toBeCloseTo(100);
  });
});
