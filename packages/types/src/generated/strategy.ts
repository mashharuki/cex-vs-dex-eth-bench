// schemas/strategy.schema.json から `pnpm types` で生成。手で直さない。

/**
 * 戦略ファイル。AI か人が書き、プログラムが採点する。
 */
export interface Strategy {
  schema_version: 1;
  strategy_id: string;
  created_at: string;
  author: {
    kind: "ai" | "human";
    name: string;
  };
  hypothesis: string;
  /**
   * @minItems 1
   */
  venues: ["binance" | "uniswap_v3_base", ...("binance" | "uniswap_v3_base")[]];
  symbol: string;
  /**
   * 戦略ごとのパラメータ。中身の形は戦略側で決める。
   */
  parameters: {
    [k: string]: unknown;
  };
}
