import { FeedHttpError } from "./http.js";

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

/**
 * CoinGecko Pro API の /simple/price で ETH と USDC の USD 価格を取る。
 * キーはヘッダーで送り、ログには出さない
 */
export async function fetchCoinGecko(options: {
  baseUrl: string;
  apiKey: string;
}): Promise<CoinGeckoPrice> {
  const url = new URL(`${options.baseUrl.replace(/\/$/, "")}/simple/price`);
  url.searchParams.set("ids", "ethereum,usd-coin");
  url.searchParams.set("vs_currencies", "usd");
  url.searchParams.set("include_last_updated_at", "true");
  url.searchParams.set("precision", "full");
  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      "x-cg-pro-api-key": options.apiKey,
    },
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.text();
  if (!res.ok) throw new FeedHttpError(res.status, body);
  return parseCoinGeckoPrice(JSON.parse(body));
}
