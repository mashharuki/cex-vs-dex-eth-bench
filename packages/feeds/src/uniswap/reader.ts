import { type Address, createPublicClient, http, zeroAddress } from "viem";
import { base } from "viem/chains";
import { BASE_ADDRESSES, factoryAbi, poolAbi, quoterV2Abi } from "./base.js";
import { spotUsdcPerEth } from "./price.js";

/**
 * Base の読み取り専用クライアント。秘密鍵を持たないので、署名も送信もできない。
 * blockNumber を渡すと、その回の読み取りを同じブロックに固定できる。
 */
export function createBaseClient(
  rpcUrl: string,
  transport: {
    timeout?: number;
    retryCount?: number;
  } = {},
) {
  return createPublicClient({
    chain: base,
    transport: http(rpcUrl, transport),
  });
}

export type BaseClient = ReturnType<typeof createBaseClient>;

/** USDC/WETH のプール。その手数料ティアにプールがなければ undefined */
export async function getPool(
  client: BaseClient,
  fee: number,
  blockNumber?: bigint,
): Promise<Address | undefined> {
  const pool = await client.readContract({
    address: BASE_ADDRESSES.uniswapV3Factory,
    abi: factoryAbi,
    functionName: "getPool",
    args: [BASE_ADDRESSES.usdc, BASE_ADDRESSES.weth, fee],
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });
  return pool === zeroAddress ? undefined : pool;
}

/** プールの現在価格（USDC/ETH） */
export async function readSpot(
  client: BaseClient,
  pool: Address,
  blockNumber?: bigint,
): Promise<number> {
  const [sqrtPriceX96] = await client.readContract({
    address: pool,
    abi: poolAbi,
    functionName: "slot0",
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });
  return spotUsdcPerEth(sqrtPriceX96);
}

/**
 * USDC → WETH の見積もり。
 * QuoterV2 は「実行してから revert する」作りで view ではないため、
 * readContract ではなく simulateContract（中身は eth_call）で戻り値を受け取る
 */
export async function quoteUsdcToWeth(
  client: BaseClient,
  fee: number,
  amountIn: bigint,
  blockNumber?: bigint,
) {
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
    ...(blockNumber === undefined ? {} : { blockNumber }),
  });
  const latencyMs = performance.now() - startedAt;
  const [amountOut, , initializedTicksCrossed, gasEstimate] = result;
  return { amountOut, initializedTicksCrossed, gasEstimate, latencyMs };
}
