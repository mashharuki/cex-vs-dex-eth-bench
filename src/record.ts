/**
 * 1回分の計測をして、data/<UTCの日付>.csv に追記する。GitHub Actions から定期実行する想定。
 * - Binance: 公開 depth API を1回取り、RECORD_SIZES_USDC の各サイズで成行買いをシミュレーション
 * - Uniswap v3（Base）: 同じブロックに固定して、手数料ティア × サイズごとに QuoterV2 で見積もり
 * 読み取りだけで、発注もトランザクション送信もしない。
 * - CoinGecko（任意）: COINGECKO_API_KEY があれば ETH の USDC 建て価格を取り、各行に基準価格の列として入れる
 * 片方が失敗しても、失敗した理由を行として残して、もう片方は記録する。
 */
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  createPublicClient,
  formatUnits,
  http,
  parseUnits,
  zeroAddress,
} from "viem";
import { base } from "viem/chains";
import {
  BASE_ADDRESSES,
  factoryAbi,
  FEE_TIERS,
  poolAbi,
  quoterV2Abi,
  USDC_DECIMALS,
  WETH_DECIMALS,
} from "./lib/base.js";
import { config } from "./lib/config.js";
import type { Level } from "./lib/orderbook.js";
import {
  binanceRows,
  type BinanceSnapshot,
  type CoinGeckoPrice,
  csvHeader,
  errorMessage,
  errorRow,
  parseCoinGeckoPrice,
  type RecordRow,
  type RunContext,
  toCsvLine,
  uniswapRow,
} from "./lib/record-rows.js";
import { spotUsdcPerEth } from "./lib/uniswap-math.js";

type DepthResponse = {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
};

const toLevels = (rows: [string, string][]): Level[] =>
  rows.map(([price, qty]) => [Number(price), Number(qty)] as const);

/**
 * Binance の板を取得する
 * @returns 
 */
async function fetchBinance(): Promise<BinanceSnapshot> {
  const url = new URL("/api/v3/depth", config.binanceBaseUrl);
  url.searchParams.set("symbol", config.binanceSymbol);
  url.searchParams.set("limit", String(config.binanceDepthLimit));

  const measuredAt = new Date().toISOString();
  const startedAt = performance.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const body = await res.text();
  const latencyMs = performance.now() - startedAt;
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${body.slice(0, 200)}`);
  }
  const depth = JSON.parse(body) as DepthResponse;
  return {
    lastUpdateId: depth.lastUpdateId,
    measuredAt,
    latencyMs,
    asks: toLevels(depth.asks),
    bids: toLevels(depth.bids),
  };
}

/** 
 * CoinGecko Pro API の /simple/price で ETH と USDC の USD 価格を取る。
 * キーはヘッダーで送り、ログには出さない
 * @param apiKey
 * @returns
 */
async function fetchCoinGecko(apiKey: string): Promise<CoinGeckoPrice> {
  // CoinGecko の API は、無料プランだと1分間に10回までしか呼べないので、失敗したらエラーとして残す
  const url = new URL(
    `${config.coingeckoBaseUrl.replace(/\/$/, "")}/simple/price`,
  );
  url.searchParams.set("ids", "ethereum,usd-coin");
  url.searchParams.set("vs_currencies", "usd");
  url.searchParams.set("include_last_updated_at", "true");
  url.searchParams.set("precision", "full");
  const res = await fetch(url, {
    headers: { accept: "application/json", "x-cg-pro-api-key": apiKey },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.text();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${body.slice(0, 200)}`);
  }
  return parseCoinGeckoPrice(JSON.parse(body));
}

// Viem の PublicClient を作る。Base RPC は公開 RPC なので、タイムアウトとリトライを設定する
const client = createPublicClient({
  chain: base,
  transport: http(config.baseRpcUrl, { timeout: 20_000, retryCount: 2 }),
});

/**
 * Uniswap の板を記録する
 * @param ctx 
 * @param blockNumber 
 * @param gasPrice 
 * @param binanceMid 
 * @returns 
 */
async function recordUniswap(
  ctx: RunContext,
  blockNumber: bigint,
  gasPrice: bigint,
  binanceMid: number | undefined,
): Promise<RecordRow[]> {
  const rows: RecordRow[] = [];
  // 公開 RPC に負荷をかけすぎないよう、ティアは順番に、サイズは並列で聞く
  for (const fee of FEE_TIERS) {
    const startedAtIso = new Date().toISOString();
    try {
      // プールのアドレスを取得する
      const pool = await client.readContract({
        address: BASE_ADDRESSES.uniswapV3Factory,
        abi: factoryAbi,
        functionName: "getPool",
        args: [BASE_ADDRESSES.usdc, BASE_ADDRESSES.weth, fee],
        blockNumber,
      });
      if (pool === zeroAddress) continue;

      // プールの現在価格を取得する
      const [sqrtPriceX96] = await client.readContract({
        address: pool,
        abi: poolAbi,
        functionName: "slot0",
        blockNumber,
      });
      const spot = spotUsdcPerEth(sqrtPriceX96);

      // サイズごとに QuoterV2 で見積もる
      const results = await Promise.all(
        config.recordSizesUsdc.map(async (sizeUsdc) => {
          const measuredAt = new Date().toISOString();
          try {
            const startedAt = performance.now();
            // QuoterV2 は「実行してから revert する」作りなので simulateContract（eth_call）で読む
            const { result } = await client.simulateContract({
              address: BASE_ADDRESSES.quoterV2,
              abi: quoterV2Abi,
              functionName: "quoteExactInputSingle",
              args: [
                {
                  tokenIn: BASE_ADDRESSES.usdc,
                  tokenOut: BASE_ADDRESSES.weth,
                  amountIn: parseUnits(String(sizeUsdc), USDC_DECIMALS),
                  fee,
                  sqrtPriceLimitX96: 0n,
                },
              ],
              blockNumber,
            });
            const latencyMs = performance.now() - startedAt;
            const [amountOut, , initializedTicksCrossed, gasEstimate] = result;
            return uniswapRow(
              ctx,
              {
                fee,
                sizeUsdc,
                measuredAt,
                latencyMs,
                spot,
                ethOut: Number(formatUnits(amountOut, WETH_DECIMALS)),
                initializedTicksCrossed,
                gasEstimate,
              },
              gasPrice,
              binanceMid,
            );
          } catch (error: unknown) {
            return errorRow(ctx, "uniswap_v3_base", measuredAt, error, {
              sizeUsdc,
              fee,
            });
          }
        }),
      );
      rows.push(...results);
    } catch (error: unknown) {
      rows.push(errorRow(ctx, "uniswap_v3_base", startedAtIso, error, { fee }));
    }
  }
  return rows;
}

/**
 * ファイルを作って行を追記する。ファイルがなければヘッダーも書く
 * @param rows 
 * @param runStarted 
 * @returns 
 */
function appendRows(rows: readonly RecordRow[], runStarted: Date): string {
  mkdirSync(config.dataDir, { recursive: true });
  const file = join(
    config.dataDir,
    `${runStarted.toISOString().slice(0, 10)}.csv`,
  );
  const lines = rows.map(toCsvLine);
  if (!existsSync(file)) lines.unshift(csvHeader());
  appendFileSync(file, `${lines.join("\n")}\n`);
  return file;
}

/** 
 * GitHub Actions の画面に結果を出す（ローカルでは何もしない）
 */
function reportToActions(lines: string[], warnings: string[]) {
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) appendFileSync(summaryFile, `${lines.join("\n")}\n`);
  if (process.env.GITHUB_ACTIONS === "true") {
    for (const w of warnings) console.log(`::warning::${w}`);
  }
}

/**
 * メイン関数
 * - Binance の板を取得する
 * - Uniswap v3（Base）の QuoterV2 で見積もる
 * - CoinGecko Pro API で ETH の USDC 建て価格を取る（キーがあれば）
 * - 失敗した理由は行として残す
 * - data/<UTCの日付>.csv に追記する
 * - GitHub Actions の画面に結果を出す（ローカルでは何もしない）
 * - すべて失敗した場合は exit code 1
 */
async function main() {
  const runStarted = new Date();
  const ctxBase = { runId: runStarted.toISOString() };

  const apiKey = config.coingeckoApiKey;

  // 並列で計測する。失敗しても他の計測は続ける
  const [blockRes, gasRes, binanceRes, coingeckoRes] = await Promise.allSettled(
    [
      client.getBlockNumber(),
      client.getGasPrice(),
      fetchBinance(),
      apiKey === undefined
        ? Promise.resolve(undefined)
        : fetchCoinGecko(apiKey),
    ],
  );

  // それぞれの結果をまとめる。失敗した場合は undefined にする
  const baseBlock =
    blockRes.status === "fulfilled" ? blockRes.value : undefined;
  const coingecko =
    coingeckoRes.status === "fulfilled" ? coingeckoRes.value : undefined;
  const ctx: RunContext = { ...ctxBase, baseBlock, coingecko };

  const rows: RecordRow[] = [];
  // キーがあるのに取れなかったとき（期限切れなど）は、理由を行として残す。他の計測は続ける
  if (coingeckoRes.status === "rejected") {
    rows.push(errorRow(ctx, "coingecko", ctx.runId, coingeckoRes.reason));
  }
  let binanceMid: number | undefined;
  if (binanceRes.status === "fulfilled") {
    const snap = binanceRes.value;
    const bid = snap.bids[0]?.[0];
    const ask = snap.asks[0]?.[0];
    binanceMid =
      bid === undefined || ask === undefined ? undefined : (bid + ask) / 2;
    rows.push(
      ...binanceRows(
        ctx,
        snap,
        config.recordSizesUsdc,
        config.binanceTakerFeeBps,
      ),
    );
  } else {
    rows.push(errorRow(ctx, "binance", ctx.runId, binanceRes.reason, {}));
  }

  if (blockRes.status === "fulfilled" && gasRes.status === "fulfilled") {
    rows.push(
      ...(await recordUniswap(ctx, blockRes.value, gasRes.value, binanceMid)),
    );
  } else {
    const reason =
      blockRes.status === "rejected"
        ? blockRes.reason
        : gasRes.status === "rejected"
          ? gasRes.reason
          : undefined;
    rows.push(errorRow(ctx, "uniswap_v3_base", ctx.runId, reason));
  }

  const file = appendRows(rows, runStarted);

  const report: string[] = [
    `### 計測 ${ctx.runId}（Base block ${baseBlock ?? "取得失敗"}）`,
    "",
    "| 取引所 | 成功 | 失敗 | 失敗の理由（先頭） |",
    "| --- | ---: | ---: | --- |",
  ];
  const warnings: string[] = [];
  for (const venue of ["binance", "uniswap_v3_base"] as const) {
    const mine = rows.filter((r) => r.venue === venue);
    const ok = mine.filter((r) => r.status === "ok").length;
    const failed = mine.filter((r) => r.status !== "ok");
    const firstError = failed.find((r) => r.error)?.error;
    report.push(
      `| ${venue} | ${ok} | ${failed.length} | ${firstError ?? "-"} |`,
    );
    if (ok === 0) {
      warnings.push(`${venue} の計測に失敗しました: ${firstError ?? "不明"}`);
    }
  }
  if (apiKey === undefined) {
    report.push("| coingecko | - | - | COINGECKO_API_KEY が未設定（列は空） |");
  } else if (coingecko === undefined) {
    const reason = rows.find((r) => r.venue === "coingecko")?.error;
    report.push(`| coingecko | 0 | 1 | ${reason ?? "-"} |`);
    warnings.push(`CoinGecko の価格を取れませんでした: ${reason ?? "不明"}`);
  } else {
    report.push(
      `| coingecko | 1 | 0 | - （ETH ${coingecko.ethUsdc.toFixed(2)} USDC） |`,
    );
  }
  console.log(report.join("\n"));
  console.log(`${rows.length} 行を ${file} に追記しました。`);
  reportToActions(report, warnings);

  if (rows.every((r) => r.status !== "ok" && r.status !== "partial")) {
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(errorMessage(error));
  console.error(error);
  process.exitCode = 1;
});
