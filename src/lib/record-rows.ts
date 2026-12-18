/**
 * 定期記録（pnpm record）で CSV に書く1行の形と、その組み立て。
 * ネットワークなしでテストできるよう、取得済みの値だけを受け取る純粋関数にしている。
 */
import { applyTakerFee, type Level, simulateMarketBuy } from "./orderbook.js";
import { diffBps } from "./uniswap-math.js";

export type Venue = "binance" | "uniswap_v3_base" | "coingecko";

/** CSV の列。順番がそのまま CSV の列順になる */
export const CSV_COLUMNS = [
  "run_id",
  "measured_at",
  "venue",
  "size_usdc",
  "fee_tier",
  "taker_fee_bps",
  "status",
  "error",
  "latency_ms",
  "base_block",
  "binance_update_id",
  "ref_price",
  "binance_mid",
  "eth_out",
  "effective_price",
  "vs_ref_bps",
  "vs_binance_mid_bps",
  "gas_estimate",
  "gas_price_gwei",
  "gas_cost_usd",
  "all_in_price",
  "all_in_vs_binance_mid_bps",
  "levels_or_ticks",
  "fully_filled",
  "coingecko_eth_usdc",
  "coingecko_updated_at",
  "vs_coingecko_bps",
  "all_in_vs_coingecko_bps",
] as const;

export type CsvColumn = (typeof CSV_COLUMNS)[number];
export type RecordRow = Partial<
  Record<CsvColumn, string | number | boolean | bigint>
>;

/** 1回の記録で共通の情報 */
export type RunContext = {
  /** この回の記録の ID（開始時刻の ISO 文字列）。同じ回の行をまとめるのに使う */
  runId: string;
  /** Base のブロック番号。取れなかったときは undefined */
  baseBlock: bigint | undefined;
  /** 同じ回に取った CoinGecko の価格。キー未設定や取得失敗なら undefined */
  coingecko?: CoinGeckoPrice | undefined;
};

export type CoinGeckoPrice = {
  /** ETH の USDC 建て価格（ETH/USD ÷ USDC/USD） */
  ethUsdc: number;
  /** CoinGecko 側で ETH の価格が更新された時刻（ISO 8601） */
  updatedAt: string | undefined;
};

/** /simple/price の応答（ids=ethereum,usd-coin、vs_currencies=usd）から ETH の USDC 建て価格を出す */
export function parseCoinGeckoPrice(body: unknown): CoinGeckoPrice {
  const data = body as Record<
    string,
    { usd?: number; last_updated_at?: number } | undefined
  >;
  const ethUsd = data.ethereum?.usd;
  const usdcUsd = data["usd-coin"]?.usd;
  if (typeof ethUsd !== "number" || !(ethUsd > 0)) {
    throw new Error("CoinGecko の応答に ethereum.usd がありません");
  }
  if (typeof usdcUsd !== "number" || !(usdcUsd > 0)) {
    throw new Error("CoinGecko の応答に usd-coin.usd がありません");
  }
  const updated = data.ethereum?.last_updated_at;
  return {
    ethUsdc: ethUsd / usdcUsd,
    updatedAt:
      typeof updated === "number"
        ? new Date(updated * 1000).toISOString()
        : undefined,
  };
}

/** CoinGecko の列（同じ回のどの行にも同じ基準価格を入れ、その価格との差を出す） */
function coingeckoColumns(
  ctx: RunContext,
  effectivePrice: number | undefined,
  allInPrice: number | undefined,
): RecordRow {
  const cg = ctx.coingecko;
  if (cg === undefined) return {};
  return {
    coingecko_eth_usdc: cg.ethUsdc.toFixed(4),
    coingecko_updated_at: cg.updatedAt,
    vs_coingecko_bps:
      effectivePrice === undefined
        ? undefined
        : diffBps(effectivePrice, cg.ethUsdc).toFixed(3),
    all_in_vs_coingecko_bps:
      allInPrice === undefined
        ? undefined
        : diffBps(allInPrice, cg.ethUsdc).toFixed(3),
  };
}

export type BinanceSnapshot = {
  lastUpdateId: number;
  measuredAt: string;
  latencyMs: number;
  asks: readonly Level[];
  bids: readonly Level[];
};

/** Binance の板1回分から、サイズごとの行を作る */
export function binanceRows(
  ctx: RunContext,
  snap: BinanceSnapshot,
  sizesUsdc: readonly number[],
  takerFeeBps: number,
): RecordRow[] {
  const bestBid = snap.bids[0]?.[0];
  const bestAsk = snap.asks[0]?.[0];
  const mid =
    bestBid === undefined || bestAsk === undefined
      ? undefined
      : (bestBid + bestAsk) / 2;

  return sizesUsdc.map((size) => {
    const base: RecordRow = {
      run_id: ctx.runId,
      measured_at: snap.measuredAt,
      venue: "binance",
      size_usdc: size,
      latency_ms: snap.latencyMs.toFixed(1),
      base_block: ctx.baseBlock,
      binance_update_id: snap.lastUpdateId,
      taker_fee_bps: takerFeeBps,
    };
    try {
      const buy = simulateMarketBuy(snap.asks, size);
      const ethOut = applyTakerFee(buy.filledBase, takerFeeBps);
      const effective = buy.spentQuote / ethOut;
      const vsMid = mid === undefined ? undefined : diffBps(effective, mid);
      return {
        ...base,
        status: buy.fullyFilled ? "ok" : "partial",
        error: buy.fullyFilled
          ? undefined
          : "取得した板の段数では指定額を使い切れませんでした",
        ref_price: mid,
        binance_mid: mid,
        eth_out: ethOut.toFixed(10),
        effective_price: effective.toFixed(4),
        vs_ref_bps: vsMid?.toFixed(3),
        vs_binance_mid_bps: vsMid?.toFixed(3),
        all_in_price: effective.toFixed(4),
        all_in_vs_binance_mid_bps: vsMid?.toFixed(3),
        levels_or_ticks: buy.levelsConsumed,
        fully_filled: buy.fullyFilled,
        ...coingeckoColumns(ctx, effective, effective),
      };
    } catch (error: unknown) {
      return { ...base, status: "error", error: errorMessage(error) };
    }
  });
}

export type UniswapQuote = {
  fee: number;
  sizeUsdc: number;
  measuredAt: string;
  latencyMs: number;
  /** プールの現在価格（USDC/ETH） */
  spot: number;
  /** 受け取れる ETH（人間の単位） */
  ethOut: number;
  initializedTicksCrossed: number;
  gasEstimate: bigint;
};

/** Uniswap の見積もり1件を行にする。gasCostUsd は gasEstimate × gasPrice をプール価格で換算した値 */
export function uniswapRow(
  ctx: RunContext,
  q: UniswapQuote,
  gasPriceWei: bigint,
  binanceMid: number | undefined,
): RecordRow {
  const effective = q.sizeUsdc / q.ethOut;
  const gasCostUsd = (Number(q.gasEstimate * gasPriceWei) / 1e18) * q.spot;
  const allIn = (q.sizeUsdc + gasCostUsd) / q.ethOut;
  return {
    run_id: ctx.runId,
    measured_at: q.measuredAt,
    venue: "uniswap_v3_base",
    size_usdc: q.sizeUsdc,
    fee_tier: q.fee,
    status: "ok",
    latency_ms: q.latencyMs.toFixed(1),
    base_block: ctx.baseBlock,
    ref_price: q.spot.toFixed(4),
    binance_mid: binanceMid,
    eth_out: q.ethOut.toFixed(10),
    effective_price: effective.toFixed(4),
    vs_ref_bps: diffBps(effective, q.spot).toFixed(3),
    vs_binance_mid_bps:
      binanceMid === undefined
        ? undefined
        : diffBps(effective, binanceMid).toFixed(3),
    gas_estimate: q.gasEstimate,
    gas_price_gwei: (Number(gasPriceWei) / 1e9).toString(),
    gas_cost_usd: gasCostUsd.toFixed(6),
    all_in_price: allIn.toFixed(4),
    all_in_vs_binance_mid_bps:
      binanceMid === undefined
        ? undefined
        : diffBps(allIn, binanceMid).toFixed(3),
    levels_or_ticks: q.initializedTicksCrossed,
    fully_filled: true,
    ...coingeckoColumns(ctx, effective, allIn),
  };
}

/** 取得に失敗したときの行。失敗も記録に残して、あとから欠測の理由を追えるようにする */
export function errorRow(
  ctx: RunContext,
  venue: Venue,
  measuredAt: string,
  error: unknown,
  extra: { sizeUsdc?: number; fee?: number } = {},
): RecordRow {
  return {
    run_id: ctx.runId,
    measured_at: measuredAt,
    venue,
    size_usdc: extra.sizeUsdc,
    fee_tier: extra.fee,
    status: "error",
    error: errorMessage(error),
    base_block: ctx.baseBlock,
  };
}

export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return (text.split("\n")[0] ?? "").slice(0, 300);
}

function csvCell(value: RecordRow[CsvColumn]): string {
  if (value === undefined) return "";
  const text = typeof value === "bigint" ? value.toString() : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csvHeader(): string {
  return CSV_COLUMNS.join(",");
}

export function toCsvLine(row: RecordRow): string {
  return CSV_COLUMNS.map((column) => csvCell(row[column])).join(",");
}

/** CSV の1行を分解する（ダブルクォートで囲んだセルに対応） */
export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}
