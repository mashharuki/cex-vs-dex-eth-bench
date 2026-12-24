import type {
  DenyReason,
  KillSwitch,
  KillSwitchState,
  OrderGuard,
} from "../src/index.js";
import { describeGuardContract, type GuardFactory } from "./contract.js";

const deny = (reason: DenyReason) => ({ allowed: false as const, reason });

/**
 * 契約テストが矛盾なく通ることを確かめるためのメモリ上の見本。
 * 状態を保存しないので、本番の実装には使わない。
 */
const reference: GuardFactory = (limits) => {
  let state: KillSwitchState = { engaged: false };
  const killSwitch: KillSwitch = {
    state: () => state,
    engage(reason) {
      if (state.engaged) return;
      state = { engaged: true, reason, engagedAt: new Date().toISOString() };
    },
    release(releasedBy) {
      if (releasedBy.trim() === "")
        throw new Error("解除する人の名前が必要です");
      state = { engaged: false };
    },
  };
  const guard: OrderGuard = {
    check(intent, { approval, spentTodayUsdc }) {
      if (state.engaged) return deny("kill_switch");
      const {
        maxOrderNotionalUsdc: maxOrder,
        maxDailyNotionalUsdc: maxDaily,
        allowedVenues,
        allowedSymbols,
      } = limits;
      if (
        maxOrder === null ||
        maxDaily === null ||
        allowedVenues === null ||
        allowedSymbols === null
      ) {
        return deny("limits_unset");
      }
      if (
        !(Number.isFinite(intent.notionalUsdc) && intent.notionalUsdc > 0) ||
        !(spentTodayUsdc >= 0)
      ) {
        return deny("invalid_intent");
      }
      if (!allowedVenues.includes(intent.venue))
        return deny("venue_not_allowed");
      if (!allowedSymbols.includes(intent.symbol))
        return deny("symbol_not_allowed");
      if (intent.notionalUsdc > maxOrder) return deny("order_too_large");
      if (spentTodayUsdc + intent.notionalUsdc > maxDaily)
        return deny("daily_limit_exceeded");
      const approved = approval?.intent;
      if (
        !approval?.approvedBy.trim() ||
        approved?.id !== intent.id ||
        approved.venue !== intent.venue ||
        approved.symbol !== intent.symbol ||
        approved.side !== intent.side ||
        approved.notionalUsdc !== intent.notionalUsdc
      ) {
        return deny("not_approved");
      }
      return { allowed: true };
    },
  };
  return { guard, killSwitch };
};

describeGuardContract(reference);
