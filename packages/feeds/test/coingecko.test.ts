import { describe, expect, it } from "vitest";
import { parseCoinGeckoPrice } from "../src/coingecko.js";

describe("parseCoinGeckoPrice", () => {
  it("ETH/USD を USDC/USD で割って USDC 建てにする", () => {
    const p = parseCoinGeckoPrice({
      ethereum: { usd: 3000, last_updated_at: 1_766_000_000 },
      "usd-coin": { usd: 0.9995, last_updated_at: 1_766_000_000 },
    });
    expect(p.ethUsdc).toBeCloseTo(3000 / 0.9995, 8);
    expect(p.updatedAt).toBe(new Date(1_766_000_000 * 1000).toISOString());
  });

  it("価格が欠けていたらエラーにする", () => {
    expect(() => parseCoinGeckoPrice({ ethereum: { usd: 3000 } })).toThrow(
      "usd-coin",
    );
  });
});
