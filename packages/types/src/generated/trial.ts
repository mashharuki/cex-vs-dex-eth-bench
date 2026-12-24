// schemas/trial.schema.json から `pnpm types` で生成。手で直さない。

/**
 * 戦略を1回試した記録。発注を伴う mode はまだ持たない。
 */
export interface Trial {
  schema_version: 1;
  trial_id: string;
  strategy_id: string;
  mode: "read_only" | "backtest" | "paper";
  started_at: string;
  finished_at: string;
  /**
   * 計測値。取れなかった値は null。
   */
  metrics: {
    [k: string]: number | null;
  };
  /**
   * 人が決めた採点ルールの結果。未採点は null。
   */
  score: null | {
    rule_id: string;
    value: number;
  };
  /**
   * 発注してよいかの人の判断。
   */
  decision:
    | {
        status: "pending";
      }
    | {
        status: "approved" | "rejected";
        decided_by: string;
        decided_at: string;
        reason?: string;
      };
}
