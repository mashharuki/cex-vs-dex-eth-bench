import { describe, expect, it } from "vitest";
import {
  type CsvRecord,
  percentile,
  summarize,
  toMarkdown,
} from "../src/lib/summary.js";

describe("percentile", () => {
  it("線形補間で中央値を出す", () => {
    expect(percentile([1, 2, 3, 4], 0.5)).toBeCloseTo(2.5);
    expect(percentile([], 0.5)).toBeUndefined();
  });
});

describe("summarize", () => {
  it("Uniswap は回ごとに ETH を多く受け取れたティアだけを使う", () => {
    const rows: CsvRecord[] = [
      {
        run_id: "r1",
        venue: "uniswap_v3_base",
        size_usdc: "1000",
        fee_tier: "500",
        status: "ok",
        eth_out: "0.33",
        all_in_vs_binance_mid_bps: "5",
      },
      {
        run_id: "r1",
        venue: "uniswap_v3_base",
        size_usdc: "1000",
        fee_tier: "3000",
        status: "ok",
        eth_out: "0.32",
        all_in_vs_binance_mid_bps: "30",
      },
      {
        run_id: "r2",
        venue: "uniswap_v3_base",
        size_usdc: "1000",
        fee_tier: "500",
        status: "ok",
        eth_out: "0.33",
        all_in_vs_binance_mid_bps: "7",
      },
      {
        run_id: "r2",
        venue: "uniswap_v3_base",
        size_usdc: "1000",
        fee_tier: "100",
        status: "error",
        eth_out: "",
      },
      {
        run_id: "r1",
        venue: "binance",
        size_usdc: "1000",
        status: "ok",
        all_in_vs_binance_mid_bps: "11",
      },
    ];
    const result = summarize(rows);
    const uni = result.find((s) => s.venue === "uniswap_v3_base");
    expect(uni?.samples).toBe(2);
    expect(uni?.errors).toBe(1);
    expect(uni?.allInVsBinanceMidBps.median).toBeCloseTo(6);
    expect(uni?.bestFeeTiers).toEqual({ "500": 2 });
    expect(toMarkdown(result, "now")).toContain(
      "| binance | 1000 | 1 | 0 | 11.00 |",
    );
  });
});
