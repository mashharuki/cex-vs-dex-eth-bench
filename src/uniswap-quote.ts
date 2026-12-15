/**
 * Base 本番の Uniswap v3 QuoterV2 で、NOTIONAL_USDC 分の USDC → WETH の見積もりを
 * 手数料ティアごとに1回ずつ取り、ガス見積もりもドル換算して表示する。
 * eth_call による読み取りだけで、トランザクションは送らない（秘密鍵不要）。
 */
import {
  createPublicClient,
  formatEther,
  formatUnits,
  http,
  parseUnits,
  zeroAddress,
} from "viem";
import { base } from "viem/chains";
import {
  BASE_ADDRESSES,
  FEE_TIERS,
  factoryAbi,
  poolAbi,
  quoterV2Abi,
  USDC_DECIMALS,
  WETH_DECIMALS,
} from "./lib/base.js";
import { config } from "./lib/config.js";
import { diffBps, priceToken1PerToken0 } from "./lib/uniswap-math.js";

const client = createPublicClient({
  chain: base,
  transport: http(config.baseRpcUrl),
});

/** プールの現在価格（USDC/ETH）。プールの token0/token1 の並びはアドレス順で決まる */
function spotUsdcPerEth(sqrtPriceX96: bigint): number {
  const wethIsToken0 =
    BigInt(BASE_ADDRESSES.weth) < BigInt(BASE_ADDRESSES.usdc);
  return wethIsToken0
    ? priceToken1PerToken0(sqrtPriceX96, WETH_DECIMALS, USDC_DECIMALS)
    : 1 / priceToken1PerToken0(sqrtPriceX96, USDC_DECIMALS, WETH_DECIMALS);
}

async function quoteTier(fee: number, amountIn: bigint) {
  const pool = await client.readContract({
    address: BASE_ADDRESSES.uniswapV3Factory,
    abi: factoryAbi,
    functionName: "getPool",
    args: [BASE_ADDRESSES.usdc, BASE_ADDRESSES.weth, fee],
  });
  if (pool === zeroAddress) {
    return { fee, pool: undefined } as const;
  }

  const [sqrtPriceX96] = await client.readContract({
    address: pool,
    abi: poolAbi,
    functionName: "slot0",
  });

  // QuoterV2 は「実行してから revert する」作りで view ではないため、
  // readContract ではなく simulateContract（中身は eth_call）で戻り値を受け取る
  const startedAt = performance.now();
  const { result } = await client.simulateContract({
    address: BASE_ADDRESSES.quoterV2,
    abi: quoterV2Abi,
    functionName: "quoteExactInputSingle",
    args: [
      {
        tokenIn: BASE_ADDRESSES.usdc,
        tokenOut: BASE_ADDRESSES.weth,
        amountIn,
        fee,
        sqrtPriceLimitX96: 0n,
      },
    ],
  });
  const latencyMs = performance.now() - startedAt;
  const [amountOut, , initializedTicksCrossed, gasEstimate] = result;

  return {
    fee,
    pool,
    spot: spotUsdcPerEth(sqrtPriceX96),
    amountOut,
    initializedTicksCrossed,
    gasEstimate,
    latencyMs,
  } as const;
}

async function main() {
  const amountIn = parseUnits(String(config.notionalUsdc), USDC_DECIMALS);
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
