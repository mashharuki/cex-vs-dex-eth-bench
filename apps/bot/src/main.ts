/**
 * Binance の板と Base の Uniswap v3 のプール価格を1回読んで、JSON で表示する。
 * 読み取り専用。発注、署名、秘密鍵の読み込みはしない。
 */
import { existsSync } from "node:fs";
import {
  createBaseClient,
  FEE_TIERS,
  fetchBinanceDepth,
  getPool,
  readSpot,
} from "@repo/feeds";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

const client = createBaseClient(
  process.env.BASE_RPC_URL || "https://mainnet.base.org",
  { timeout: 20_000, retryCount: 2 },
);

const failure = (error: unknown) => ({
  error: (error instanceof Error ? error.message : String(error)).split(
    "\n",
  )[0],
});

async function readBinance() {
  const snapshot = await fetchBinanceDepth({
    baseUrl: process.env.BINANCE_BASE_URL || "https://data-api.binance.vision",
    symbol: process.env.BINANCE_SYMBOL || "ETHUSDC",
    limit: 5,
    timeoutMs: 15_000,
  });
  return { bestBid: snapshot.bids[0]?.[0], bestAsk: snapshot.asks[0]?.[0] };
}

async function readPool(fee: number) {
  try {
    const pool = await getPool(client, fee);
    if (pool === undefined) return { fee };
    return { fee, spot: await readSpot(client, pool) };
  } catch (error: unknown) {
    return { fee, ...failure(error) };
  }
}

const readAt = new Date().toISOString();
const binance = await readBinance().catch(failure);
const uniswap = [];
// 公開 RPC に負荷をかけすぎないよう、順番に読む
for (const fee of FEE_TIERS) uniswap.push(await readPool(fee));

console.log(
  JSON.stringify(
    { mode: "read_only", readAt, binance, uniswapV3Base: uniswap },
    null,
    2,
  ),
);
if ("error" in binance && uniswap.every((p) => "error" in p)) {
  process.exitCode = 1;
}
