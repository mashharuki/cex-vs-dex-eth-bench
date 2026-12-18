import { existsSync } from "node:fs";

// .env があれば読み込む（Node 22 の process.loadEnvFile を使い、dotenv は入れない）
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

/**
 * 環境変数から数値を読み込む
 * @param name 
 * @param fallback 
 * @returns 
 */
function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} は正の数で指定してください: ${raw}`);
  }
  return value;
}

/**
 * 環境変数から数値のリストを読み込む
 * @param name 
 * @param fallback 
 * @returns 
 */
function readNumberList(name: string, fallback: number[]): number[] {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const values = raw.split(",").map((v) => Number(v.trim()));
  if (
    values.length === 0 ||
    values.some((v) => !Number.isFinite(v) || v <= 0)
  ) {
    throw new Error(`${name} は正の数のカンマ区切りで指定してください: ${raw}`);
  }
  return values;
}

// 設定値をまとめる
export const config = {
  baseRpcUrl: process.env.BASE_RPC_URL || "https://mainnet.base.org",
  binanceBaseUrl:
    process.env.BINANCE_BASE_URL || "https://data-api.binance.vision",
  binanceSymbol: process.env.BINANCE_SYMBOL || "ETHUSDC",
  binanceDepthLimit: readNumber("BINANCE_DEPTH_LIMIT", 100),
  binanceTakerFeeBps: readNumber("BINANCE_TAKER_FEE_BPS", 10),
  notionalUsdc: readNumber("NOTIONAL_USDC", 1000),
  /** CoinGecko の API キー（任意）。未設定なら CoinGecko の列は空のまま記録する */
  coingeckoApiKey: process.env.COINGECKO_API_KEY || undefined,
  /** CoinGecko Pro API（Analyst などの有料プラン）のルート URL */
  coingeckoBaseUrl:
    process.env.COINGECKO_BASE_URL || "https://pro-api.coingecko.com/api/v3",
  /** 記録（pnpm record）で見積もるサイズ（USDC） */
  recordSizesUsdc: readNumberList("RECORD_SIZES_USDC", [100, 1000, 10000]),
  /** 記録した CSV の置き場所 */
  dataDir: process.env.DATA_DIR || "data",
} as const;
