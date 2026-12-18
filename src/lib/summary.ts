/**
 * 記録した CSV の行を、取引所（venue）× サイズごとに集計する純粋関数。
 * Uniswap は回ごと・サイズごとに、いちばん多く ETH を受け取れた手数料ティアの行だけを使う。
 */

export type CsvRecord = Record<string, string>;

/** 線形補間のパーセンタイル（p は 0〜1）。空なら undefined */
export function percentile(
  values: readonly number[],
  p: number,
): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const pos = (sorted.length - 1) * p;
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  const lo = sorted[lower] as number;
  const hi = sorted[upper] as number;
  return lo + (hi - lo) * (pos - lower);
}

export type GroupSummary = {
  venue: string;
  sizeUsdc: number;
  /** 集計に使えた回数 */
  samples: number;
  /** 失敗した行の数（Uniswap はティア単位で数える） */
  errors: number;
  firstAt: string | undefined;
  lastAt: string | undefined;
  /** Binance 仲値比のコスト（bps）。Uniswap はガス代込み */
  allInVsBinanceMidBps: { p10?: number; median?: number; p90?: number };
  /** CoinGecko の ETH 価格（USDC 建て）比のコスト（bps）。Uniswap はガス代込み。キーがない期間は数に入らない */
  allInVsCoinGeckoBpsMedian: number | undefined;
  /** CoinGecko の列が入っていた回数 */
  coingeckoSamples: number;
  /** 自分の基準価格（Binance は仲値、Uniswap はプール価格）比のコスト（bps、ガス代抜き） */
  vsRefBpsMedian: number | undefined;
  latencyMsMedian: number | undefined;
  gasCostUsdMedian: number | undefined;
  /** Uniswap でいちばん有利だった手数料ティアと、その回数 */
  bestFeeTiers: Record<string, number>;
};

function num(value: string | undefined): number | undefined {
  if (value === undefined || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function nums(rows: readonly CsvRecord[], column: string): number[] {
  return rows
    .map((r) => num(r[column]))
    .filter((v): v is number => v !== undefined);
}

export function summarize(rows: readonly CsvRecord[]): GroupSummary[] {
  const groups = new Map<string, CsvRecord[]>();
  for (const row of rows) {
    const size = num(row.size_usdc);
    if (!row.venue || size === undefined) continue;
    const key = `${row.venue}\t${size}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const result: GroupSummary[] = [];
  for (const [key, list] of groups) {
    const [venue = "", sizeText = "0"] = key.split("\t");
    const errors = list.filter((r) => r.status === "error").length;
    const usable = list.filter((r) => r.status === "ok");

    // Uniswap は回ごとに ETH をいちばん多く受け取れたティアを選ぶ
    let picked = usable;
    const bestFeeTiers: Record<string, number> = {};
    if (venue === "uniswap_v3_base") {
      const byRun = new Map<string, CsvRecord>();
      for (const r of usable) {
        const current = byRun.get(r.run_id ?? "");
        if (
          current === undefined ||
          (num(r.eth_out) ?? 0) > (num(current.eth_out) ?? 0)
        ) {
          byRun.set(r.run_id ?? "", r);
        }
      }
      picked = [...byRun.values()];
      for (const r of picked) {
        const tier = r.fee_tier ?? "";
        bestFeeTiers[tier] = (bestFeeTiers[tier] ?? 0) + 1;
      }
    }

    const times = picked
      .map((r) => r.measured_at ?? "")
      .filter(Boolean)
      .sort();
    const allIn = nums(picked, "all_in_vs_binance_mid_bps");
    result.push({
      venue,
      sizeUsdc: Number(sizeText),
      samples: picked.length,
      errors,
      firstAt: times[0],
      lastAt: times.at(-1),
      allInVsBinanceMidBps: {
        p10: percentile(allIn, 0.1),
        median: percentile(allIn, 0.5),
        p90: percentile(allIn, 0.9),
      },
      allInVsCoinGeckoBpsMedian: percentile(
        nums(picked, "all_in_vs_coingecko_bps"),
        0.5,
      ),
      coingeckoSamples: nums(picked, "all_in_vs_coingecko_bps").length,
      vsRefBpsMedian: percentile(nums(picked, "vs_ref_bps"), 0.5),
      latencyMsMedian: percentile(nums(picked, "latency_ms"), 0.5),
      gasCostUsdMedian: percentile(nums(picked, "gas_cost_usd"), 0.5),
      bestFeeTiers,
    });
  }

  return result.sort((a, b) =>
    a.sizeUsdc === b.sizeUsdc
      ? a.venue.localeCompare(b.venue)
      : a.sizeUsdc - b.sizeUsdc,
  );
}

function fmt(value: number | undefined, digits: number): string {
  return value === undefined ? "-" : value.toFixed(digits);
}

/** 集計結果を Markdown の表にする */
export function toMarkdown(
  summaries: readonly GroupSummary[],
  generatedAt: string,
): string {
  const lines = [
    "# 計測の集計",
    "",
    `集計日時（UTC）: ${generatedAt}`,
    "",
    "- コストは Binance の仲値（同じ回に取得）と比べて何 bps 不利かです。Binance はテイカー手数料込み、Uniswap はプール手数料と L2 ガス代込みです（L1 データ手数料は含みません）。",
    "- CoinGecko 比は、同じ回に取った CoinGecko の ETH 価格（ETH/USD を USDC/USD で割った USDC 建て）との差です。取れた回だけで集計しています。",
    "- Uniswap は回ごとに、いちばん多く ETH を受け取れた手数料ティアを使っています。",
    "- 数値は計測した期間の値です。手数料率やガス代は変わります。",
    "",
    "| 取引所 | サイズ(USDC) | 回数 | 失敗 | コスト中央値(bps) | p10〜p90(bps) | CoinGecko比 中央値(bps)〔回数〕 | 自分の基準価格比 中央値(bps) | ガス代 中央値(USD) | 応答時間 中央値(ms) | 有利だったティア | 期間 |",
    "| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | --- | --- |",
  ];
  for (const s of summaries) {
    const tiers = Object.entries(s.bestFeeTiers)
      .sort((a, b) => b[1] - a[1])
      .map(([tier, count]) => `${tier}: ${count}回`)
      .join(", ");
    lines.push(
      `| ${s.venue} | ${s.sizeUsdc} | ${s.samples} | ${s.errors} | ${fmt(s.allInVsBinanceMidBps.median, 2)} | ${fmt(s.allInVsBinanceMidBps.p10, 2)}〜${fmt(s.allInVsBinanceMidBps.p90, 2)} | ${fmt(s.allInVsCoinGeckoBpsMedian, 2)}〔${s.coingeckoSamples}〕 | ${fmt(s.vsRefBpsMedian, 2)} | ${fmt(s.gasCostUsdMedian, 4)} | ${fmt(s.latencyMsMedian, 0)} | ${tiers || "-"} | ${s.firstAt ?? "-"} 〜 ${s.lastAt ?? "-"} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}
