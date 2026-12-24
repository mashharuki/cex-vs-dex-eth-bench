import { FeedHttpError } from "./http.js";

/** 板の1段: [価格, 数量]。Binance は文字列で返すので、取得後に数値へ変換して渡す */
export type Level = readonly [price: number, quantity: number];

export type BinanceSnapshot = {
  lastUpdateId: number;
  measuredAt: string;
  latencyMs: number;
  asks: readonly Level[];
  bids: readonly Level[];
};

type DepthResponse = {
  lastUpdateId: number;
  bids: [string, string][];
  asks: [string, string][];
};

const toLevels = (rows: [string, string][]): Level[] =>
  rows.map(([price, qty]) => [Number(price), Number(qty)] as const);

/** 公開の depth API（APIキー不要）で板を1回取る */
export async function fetchBinanceDepth(options: {
  baseUrl: string;
  symbol: string;
  limit: number;
  timeoutMs?: number;
}): Promise<BinanceSnapshot> {
  const url = new URL("/api/v3/depth", options.baseUrl);
  url.searchParams.set("symbol", options.symbol);
  url.searchParams.set("limit", String(options.limit));

  const measuredAt = new Date().toISOString();
  const startedAt = performance.now();
  const res = await fetch(
    url,
    options.timeoutMs === undefined
      ? {}
      : { signal: AbortSignal.timeout(options.timeoutMs) },
  );
  const body = await res.text();
  const latencyMs = performance.now() - startedAt;
  if (!res.ok) throw new FeedHttpError(res.status, body);

  const depth = JSON.parse(body) as DepthResponse;
  return {
    lastUpdateId: depth.lastUpdateId,
    measuredAt,
    latencyMs,
    asks: toLevels(depth.asks),
    bids: toLevels(depth.bids),
  };
}
