/**
 * 発注ガードとキルスイッチのインターフェース。実装はまだ持たない。
 * 実装は test/contract.ts の振る舞いをすべて満たすこと。
 * 基本は「分からないときは拒否する」。
 */

/** これから出そうとしている注文。送信に必要な情報（署名、キー）は持たない */
export type OrderIntent = {
  id: string;
  venue: string;
  symbol: string;
  side: "buy" | "sell";
  notionalUsdc: number;
};

/** 上限。値は人が config/limits.yaml に決める。null（未設定）が1つでもあれば拒否する */
export type Limits = {
  maxOrderNotionalUsdc: number | null;
  maxDailyNotionalUsdc: number | null;
  allowedVenues: readonly string[] | null;
  allowedSymbols: readonly string[] | null;
};

/** 人の承認。承認した注文の中身ごと持ち、中身が1つでも違う注文には使えない */
export type Approval = {
  intent: OrderIntent;
  approvedBy: string;
  approvedAt: string;
};

export type KillSwitchState =
  { engaged: false } | { engaged: true; reason: string; engagedAt: string };

export interface KillSwitch {
  state(): KillSwitchState;
  /** 止める。すでに止まっていれば、最初の理由と時刻を残す */
  engage(reason: string): void;
  /** 解除は人の名前が必要。空の名前では解除しない */
  release(releasedBy: string): void;
}

export type DenyReason =
  | "kill_switch"
  | "limits_unset"
  | "invalid_intent"
  | "venue_not_allowed"
  | "symbol_not_allowed"
  | "order_too_large"
  | "daily_limit_exceeded"
  | "not_approved";

export type GuardDecision =
  { allowed: true } | { allowed: false; reason: DenyReason };

export type GuardContext = {
  approval: Approval | null;
  /** 今日すでに使った額。呼び出し側が記録から出す */
  spentTodayUsdc: number;
};

export interface OrderGuard {
  check(intent: OrderIntent, context: GuardContext): GuardDecision;
}
