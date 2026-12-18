import { existsSync } from "node:fs";

// .env があれば読み込む（Node 22 の process.loadEnvFile を使い、dotenv は入れない）
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} は正の数で指定してください: ${raw}`);
  }
  return value;
}

export const config = {
  baseRpcUrl: process.env.BASE_RPC_URL || "https://mainnet.base.org",
  binanceBaseUrl:
    process.env.BINANCE_BASE_URL || "https://data-api.binance.vision",
  binanceSymbol: process.env.BINANCE_SYMBOL || "ETHUSDC",
  binanceDepthLimit: readNumber("BINANCE_DEPTH_LIMIT", 100),
  binanceTakerFeeBps: readNumber("BINANCE_TAKER_FEE_BPS", 10),
  notionalUsdc: readNumber("NOTIONAL_USDC", 1000),
} as const;
