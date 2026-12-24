/**
 * Base 本番の Uniswap v3 QuoterV2 で、NOTIONAL_USDC 分の USDC → WETH の見積もりを
 * 手数料ティアごとに1回ずつ取り、ガス見積もりもドル換算して表示する。
 * eth_call による読み取りだけで、トランザクションは送らない（秘密鍵不要）。
 */
import {
  createBaseClient,
  FEE_TIERS,
  getPool,
  quoteUsdcToWeth,
  readSpot,
  USDC_DECIMALS,
  WETH_DECIMALS,
} from "@repo/feeds";
import { formatEther, formatUnits, parseUnits } from "viem";
import { config } from "./lib/config.js";
import { diffBps } from "./lib/uniswap-math.js";

// Base RPC で public client を作る
const client = createBaseClient(config.baseRpcUrl);

// Uniswap v3 の QuoterV2 で見積もる
async function quoteTier(fee: number, amountIn: bigint) {
  const pool = await getPool(client, fee);
  if (pool === undefined) {
    return { fee, pool: undefined } as const;
  }
  const spot = await readSpot(client, pool);
  const quote = await quoteUsdcToWeth(client, fee, amountIn);
  return { fee, pool, spot, ...quote } as const;
}

/**
 * メイン関数
 * - Base RPC でブロック番号とガス価格を取得する
 * - 手数料ティアごとに QuoterV2 で見積もる
 * - 結果を表形式で表示する
 * - いちばん多く受け取れる手数料ティアを表示する
 * - 失敗したティアがあっても他のティアは表示する
 * - トランザクションは送らない（秘密鍵不要）
 */
async function main() {
  // 見積もる USDC の量を wei 単位に変換する
  const amountIn = parseUnits(String(config.notionalUsdc), USDC_DECIMALS);
  // Base RPC でブロック番号とガス価格を取得する
  const [blockNumber, gasPrice] = await Promise.all([
    client.getBlockNumber(),
    client.getGasPrice(),
  ]);

  // 手数料ティアごとに見積もる。存在しないプールや失敗したティアがあっても他は表示する
  const quotes = await Promise.all(
    FEE_TIERS.map(async (fee) => {
      try {
        return await quoteTier(fee, amountIn);
      } catch (error: unknown) {
        return { fee, error } as const;
      }
    }),
  );

  const rows = quotes.map((q) => {
    const fee = q.fee;
    if ("error" in q) {
      const reason =
        q.error instanceof Error
          ? q.error.message.split("\n")[0]
          : String(q.error);
      return { 手数料ティア: fee, 結果: `失敗: ${reason}` };
    }
    if (q.pool === undefined) {
      return { 手数料ティア: fee, 結果: "プールなし" };
    }
    const ethOut = Number(formatUnits(q.amountOut, WETH_DECIMALS));
    const effectivePrice = config.notionalUsdc / ethOut;
    const gasCostWei = q.gasEstimate * gasPrice;
    const gasCostUsd = Number(formatEther(gasCostWei)) * q.spot;
    return {
      手数料ティア: fee,
      "手数料率(%)": fee / 10_000,
      結果: "OK",
      プール: q.pool,
      "プール現在価格(USDC/ETH)": q.spot.toFixed(4),
      受け取れるETH: ethOut.toFixed(8),
      "実効価格(プール手数料込み)": effectivePrice.toFixed(4),
      "現在価格比(bps)": diffBps(effectivePrice, q.spot).toFixed(3),
      またいだtick数: q.initializedTicksCrossed,
      gasEstimate: q.gasEstimate.toString(),
      "L2ガス代(USD)": gasCostUsd.toFixed(6),
      "Quoter応答時間(ms)": q.latencyMs.toFixed(1),
      _amountOut: q.amountOut,
    };
  });

  console.log(
    `Base Uniswap v3: ${config.notionalUsdc} USDC → WETH（block ${blockNumber}, gasPrice ${formatUnits(gasPrice, 9)} gwei）`,
  );
  console.table(
    rows.map(({ _amountOut, ...row }: Record<string, unknown>) => row),
  );

  const best = rows
    .filter((r): r is typeof r & { _amountOut: bigint } => "_amountOut" in r)
    .sort((a, b) =>
      b._amountOut > a._amountOut ? 1 : b._amountOut < a._amountOut ? -1 : 0,
    )[0];
  if (best) {
    console.log(
      `いちばん多く受け取れるのは手数料ティア ${best.手数料ティア} のプールです。`,
    );
  }
  console.log(
    "注: ガス代は L2 の実行ガス（gasEstimate × gasPrice）だけで、Base の L1 データ手数料は含みません。",
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
