import { describe, expect, it } from "vitest";
import {
  binanceRows,
  CSV_COLUMNS,
  csvHeader,
  errorRow,
  parseCoinGeckoPrice,
  parseCsvLine,
  toCsvLine,
  uniswapRow,
} from "../src/lib/record-rows.js";

const ctx = { runId: "2026-12-18T00:00:00.000Z", baseBlock: 123n };

describe("binanceRows", () => {
  it("サイズごとに1行作り、仲値比のコストに手数料を含める", () => {
    const rows = binanceRows(
      ctx,
      {
        lastUpdateId: 1,
        measuredAt: ctx.runId,
        latencyMs: 12.34,
        asks: [[3001, 10]],
        bids: [[2999, 10]],
      },
      [100, 1000],
      10,
    );
    expect(rows).toHaveLength(2);
    const row = rows[1];
    expect(row?.status).toBe("ok");
    expect(row?.binance_mid).toBe(3000);
    // 実効価格 = 3001 / (1 - 0.001)、仲値 3000 との差
    const expected = ((3001 / 0.999 - 3000) / 3000) * 10_000;
    expect(Number(row?.all_in_vs_binance_mid_bps)).toBeCloseTo(expected, 2);
    expect(row?.base_block).toBe(123n);
  });

  it("板が足りないときは partial にする", () => {
    const [row] = binanceRows(
      ctx,
      {
        lastUpdateId: 1,
        measuredAt: ctx.runId,
        latencyMs: 1,
        asks: [[3000, 0.01]],
        bids: [[2999, 1]],
      },
      [10_000],
      10,
    );
    expect(row?.status).toBe("partial");
    expect(row?.fully_filled).toBe(false);
  });
});

describe("uniswapRow", () => {
  it("ガス代を USD に換算し、ガス代込みの価格も出す", () => {
    const row = uniswapRow(
      ctx,
      {
        fee: 500,
        sizeUsdc: 1000,
        measuredAt: ctx.runId,
        latencyMs: 50,
        spot: 3000,
        ethOut: 0.33,
        initializedTicksCrossed: 1,
        gasEstimate: 100_000n,
      },
      10_000_000n, // 0.01 gwei
      3000,
    );
    // 100,000 gas × 0.01 gwei = 1e-6 ETH = 0.003 USD
    expect(Number(row.gas_cost_usd)).toBeCloseTo(0.003, 6);
    expect(Number(row.all_in_price)).toBeCloseTo(1000.003 / 0.33, 3);
    expect(row.fee_tier).toBe(500);
  });
});

describe("CSV", () => {
  it("カンマや引用符を含むエラーも往復できる", () => {
    const row = errorRow(
      ctx,
      "binance",
      ctx.runId,
      new Error('HTTP 451 {"code":0,"msg":"a, b"}'),
    );
    const line = toCsvLine(row);
    const cells = parseCsvLine(line);
    expect(cells).toHaveLength(CSV_COLUMNS.length);
    expect(cells[CSV_COLUMNS.indexOf("error")]).toBe(
      'HTTP 451 {"code":0,"msg":"a, b"}',
    );
    expect(parseCsvLine(csvHeader())).toEqual([...CSV_COLUMNS]);
  });
});

describe("CoinGecko", () => {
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

  it("CoinGecko の価格があれば、各行にその価格との差を入れる", () => {
    const withCg = {
      ...ctx,
      coingecko: { ethUsdc: 3000, updatedAt: undefined },
    };
    const row = uniswapRow(
      withCg,
      {
        fee: 500,
        sizeUsdc: 1000,
        measuredAt: ctx.runId,
        latencyMs: 50,
        spot: 3000,
        ethOut: 1000 / 3003,
        initializedTicksCrossed: 0,
        gasEstimate: 0n,
      },
      0n,
      3000,
    );
    expect(Number(row.vs_coingecko_bps)).toBeCloseTo(10, 2);
    expect(Number(row.all_in_vs_coingecko_bps)).toBeCloseTo(10, 2);
    // CoinGecko がない回は列が空
    const [binance] = binanceRows(
      ctx,
      {
        lastUpdateId: 1,
        measuredAt: ctx.runId,
        latencyMs: 1,
        asks: [[3000, 1]],
        bids: [[2999, 1]],
      },
      [100],
      10,
    );
    expect(binance?.coingecko_eth_usdc).toBeUndefined();
  });
});
