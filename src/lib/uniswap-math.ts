const Q96 = 2n ** 96n;

/**
 * Uniswap v3 の sqrtPriceX96 から「token0 1枚あたりの token1 の量」を人間の単位で返す。
 * 例: token0 = WETH(18桁), token1 = USDC(6桁) なら USDC/ETH の価格になる。
 * 記事用の表示値なので、精度は Number で十分とする。
 */
export function priceToken1PerToken0(
  sqrtPriceX96: bigint,
  decimals0: number,
  decimals1: number,
): number {
  // 精度を保つため、先に 2^96 で割った比を Number にしてから2乗する
  const ratio = Number(sqrtPriceX96) / Number(Q96);
  return ratio * ratio * 10 ** (decimals0 - decimals1);
}

/** 実効価格が基準価格から何 bps 不利か */
export function diffBps(
  effectivePrice: number,
  referencePrice: number,
): number {
  return ((effectivePrice - referencePrice) / referencePrice) * 10_000;
}
