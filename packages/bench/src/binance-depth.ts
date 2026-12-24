/**
 * Binance の公開市場データ API から板を1回取り、
 * NOTIONAL_USDC 分を成行で買った場合の平均約定価格とスリッページを表示する。
 * APIキー不要・発注なし。
 */

import {
  type BinanceSnapshot,
  FeedHttpError,
  fetchBinanceDepth,
} from "@repo/feeds";
import { config } from "./lib/config.js";
import { applyTakerFee, simulateMarketBuy } from "./lib/orderbook.js";

/**
 * メイン関数
 */
async function main() {
  // Binance の板を取得する
  let snapshot: BinanceSnapshot;
  try {
    snapshot = await fetchBinanceDepth({
      baseUrl: config.binanceBaseUrl,
      symbol: config.binanceSymbol,
      limit: config.binanceDepthLimit,
    });
  } catch (error: unknown) {
    if (!(error instanceof FeedHttpError)) throw error;
    throw new Error(
      `Binance depth の取得に失敗しました: HTTP ${error.status} ${error.body}`,
    );
  }
  const { asks, bids, latencyMs, lastUpdateId } = snapshot;
  const bestBid = bids[0]?.[0];

  const buy = simulateMarketBuy(asks, config.notionalUsdc);
  const receivedEth = applyTakerFee(buy.filledBase, config.binanceTakerFeeBps);
  const effectivePrice = buy.spentQuote / receivedEth;
  const mid = bestBid === undefined ? undefined : (bestBid + buy.bestAsk) / 2;

  console.log(
    `Binance ${config.binanceSymbol} 板（lastUpdateId ${lastUpdateId}）`,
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
