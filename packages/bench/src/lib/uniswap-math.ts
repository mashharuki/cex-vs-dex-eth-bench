/**
 * 実効価格が基準価格から何 bps 不利か
 */
export function diffBps(
  effectivePrice: number,
  referencePrice: number,
): number {
  return ((effectivePrice - referencePrice) / referencePrice) * 10_000;
}
