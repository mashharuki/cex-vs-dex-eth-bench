/**
 * Binance の公開市場データ API から板を1回取り、
 * NOTIONAL_USDC 分を成行で買った場合の平均約定価格とスリッページを表示する。
 * APIキー不要・発注なし。
 */
import { config } from "./lib/config.js";
import {
  applyTakerFee,
  type Level,
  simulateMarketBuy,
} from "./lib/orderbook.js";

type DepthResponse = {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
};

function toLevels(rows: [string, string][]): Level[] {
  return rows.map(([price, qty]) => [Number(price), Number(qty)] as const);
}

/**
 * メイン関数
 */
async function main() {
  // Binance の板を取得する
  const url = new URL("/api/v3/depth", config.binanceBaseUrl);
  url.searchParams.set("symbol", config.binanceSymbol);
  url.searchParams.set("limit", String(config.binanceDepthLimit));

  const startedAt = performance.now();
  const res = await fetch(url);
  const body = await res.text();
  const latencyMs = performance.now() - startedAt;

  if (!res.ok) {
    throw new Error(
      `Binance depth の取得に失敗しました: HTTP ${res.status} ${body}`,
    );
  }

  const depth = JSON.parse(body) as DepthResponse;
  const asks = toLevels(depth.asks);
  const bids = toLevels(depth.bids);
  const bestBid = bids[0]?.[0];

  const buy = simulateMarketBuy(asks, config.notionalUsdc);
  const receivedEth = applyTakerFee(buy.filledBase, config.binanceTakerFeeBps);
  const effectivePrice = buy.spentQuote / receivedEth;
  const mid = bestBid === undefined ? undefined : (bestBid + buy.bestAsk) / 2;

  console.log(
    `Binance ${config.binanceSymbol} 板（lastUpdateId ${depth.lastUpdateId}）`,
  );
  console.table({
    取得時刻: new Date().toISOString(),
    "応答時間(ms)": latencyMs.toFixed(1),
    取得した売り板の段数: asks.length,
    最良買い気配: bestBid,
    最良売り気配: buy.bestAsk,
    仲値: mid,
    "購入額(USDC)": buy.spentQuote,
    食べた段数: buy.levelsConsumed,
    "平均約定価格(手数料前)": buy.avgPrice.toFixed(4),
    "スリッページ(bps, 最良売り比)": buy.slippageBps.toFixed(3),
    手数料前に買えるETH: buy.filledBase.toFixed(8),
    [`手数料後のETH(テイカー${config.binanceTakerFeeBps}bps)`]:
      receivedEth.toFixed(8),
    "実効価格(手数料込み)": effectivePrice.toFixed(4),
    "実効価格の仲値比(bps)":
      mid === undefined
        ? undefined
        : (((effectivePrice - mid) / mid) * 10_000).toFixed(3),
    指定額を使い切れたか: buy.fullyFilled,
  });

  if (!buy.fullyFilled) {
    console.warn(
      "取得した板では指定額を使い切れませんでした。BINANCE_DEPTH_LIMIT を増やしてください。",
    );
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
