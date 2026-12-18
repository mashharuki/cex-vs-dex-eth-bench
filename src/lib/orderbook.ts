/** 板の1段: [価格, 数量]。Binance は文字列で返すので、取得後に数値へ変換して渡す */
export type Level = readonly [price: number, quantity: number];

export type MarketBuyResult = {
  /** 使った見積もり通貨の量（USDC）。板が足りなければ quoteAmount より小さくなる */
  spentQuote: number;
  /** 買えた量（ETH）。手数料を引く前 */
  filledBase: number;
  /** 平均約定価格（USDC/ETH） */
  avgPrice: number;
  /** 最良売り気配（USDC/ETH） */
  bestAsk: number;
  /** 最良売り気配からのズレ（bps）。板の厚みによるスリッページ */
  slippageBps: number;
  /** 食べた段数 */
  levelsConsumed: number;
  /** 指定額をすべて使い切れたか（取得した段数が足りないと false） */
  fullyFilled: boolean;
};

/**
 * 見積もり通貨で quoteAmount 分を成行買いしたとき、売り板を上から食べた結果を計算する。
 * 手数料はここでは引かない（applyTakerFee で別に計算する）。
 */
export function simulateMarketBuy(
  asks: readonly Level[],
  quoteAmount: number,
): MarketBuyResult {
  if (!(quoteAmount > 0)) {
    throw new Error("quoteAmount は正の数にしてください");
  }
  const best = asks[0];
  if (best === undefined) {
    throw new Error("売り板が空です");
  }

  let remaining = quoteAmount;
  let filledBase = 0;
  let levelsConsumed = 0;

  for (const [price, quantity] of asks) {
    if (remaining <= 0) break;
    const levelQuote = price * quantity;
    levelsConsumed += 1;
    if (levelQuote >= remaining) {
      filledBase += remaining / price;
      remaining = 0;
      break;
    }
    filledBase += quantity;
    remaining -= levelQuote;
  }

  const spentQuote = quoteAmount - remaining;
  const avgPrice = spentQuote / filledBase;
  const bestAsk = best[0];

  return {
    spentQuote,
    filledBase,
    avgPrice,
    bestAsk,
    slippageBps: ((avgPrice - bestAsk) / bestAsk) * 10_000,
    levelsConsumed,
    fullyFilled: remaining <= 0,
  };
}

/** テイカー手数料を受け取る通貨（ETH）から引いたときの、手元に残る量 */
export function applyTakerFee(filledBase: number, feeBps: number): number {
  return filledBase * (1 - feeBps / 10_000);
}
