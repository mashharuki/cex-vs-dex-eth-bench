import { describe, expect, it } from "vitest";
import type {
  Approval,
  DenyReason,
  KillSwitch,
  Limits,
  OrderGuard,
  OrderIntent,
} from "../src/index.js";

export type GuardFactory = (limits: Limits) => {
  guard: OrderGuard;
  killSwitch: KillSwitch;
};

// ここの数値はテスト専用。実際の上限は人が config/limits.yaml に決める
const limits: Limits = {
  maxOrderNotionalUsdc: 10,
  maxDailyNotionalUsdc: 25,
  allowedVenues: ["venue-a"],
  allowedSymbols: ["AAA/BBB"],
};
const intent: OrderIntent = {
  id: "o-1",
  venue: "venue-a",
  symbol: "AAA/BBB",
  side: "buy",
  notionalUsdc: 10,
};
const approve = (target: OrderIntent): Approval => ({
  intent: target,
  approvedBy: "tester",
  approvedAt: "2026-01-02T03:04:05Z",
});

/** 発注ガードの実装が満たすべき振る舞い。実装を足したらこの関数に渡して確かめる */
export function describeGuardContract(create: GuardFactory) {
  const check = (
    target: OrderIntent,
    options: {
      limits?: Limits;
      approval?: Approval | null;
      spentTodayUsdc?: number;
    } = {},
  ) =>
    create(options.limits ?? limits).guard.check(target, {
      approval:
        options.approval === undefined ? approve(target) : options.approval,
      spentTodayUsdc: options.spentTodayUsdc ?? 0,
    });
  const denied = (reason: DenyReason) => ({ allowed: false, reason });

  describe("発注ガード", () => {
    it("上限内で、同じ注文への承認があれば通す", () => {
      expect(check(intent, { spentTodayUsdc: 15 })).toEqual({ allowed: true });
    });

    it.each(Object.keys(limits) as (keyof Limits)[])(
      "%s が未設定なら拒否する",
      (key) => {
        expect(check(intent, { limits: { ...limits, [key]: null } })).toEqual(
          denied("limits_unset"),
        );
      },
    );

    it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
      "金額が %s の注文は拒否する",
      (notionalUsdc) => {
        expect(check({ ...intent, notionalUsdc })).toEqual(
          denied("invalid_intent"),
        );
      },
    );

    it.each([Number.NaN, -1])(
      "使用済みの額が %s なら拒否する",
      (spentTodayUsdc) => {
        expect(check(intent, { spentTodayUsdc })).toEqual(
          denied("invalid_intent"),
        );
      },
    );

    it("許可していない取引所と銘柄は拒否する", () => {
      expect(check({ ...intent, venue: "other" })).toEqual(
        denied("venue_not_allowed"),
      );
      expect(check({ ...intent, symbol: "CCC/BBB" })).toEqual(
        denied("symbol_not_allowed"),
      );
    });

    it("1回と1日の上限を超えたら拒否する", () => {
      expect(check({ ...intent, notionalUsdc: 10.01 })).toEqual(
        denied("order_too_large"),
      );
      expect(check(intent, { spentTodayUsdc: 15.01 })).toEqual(
        denied("daily_limit_exceeded"),
      );
    });

    it("承認がない、または承認した内容と違う注文は拒否する", () => {
      expect(check(intent, { approval: null })).toEqual(denied("not_approved"));
      const approval = approve(intent);
      for (const changed of [
        { ...intent, id: "o-2" },
        { ...intent, side: "sell" as const },
        { ...intent, notionalUsdc: 9 },
      ]) {
        expect(check(changed, { approval })).toEqual(denied("not_approved"));
      }
      expect(
        check(intent, { approval: { ...approval, approvedBy: "" } }),
      ).toEqual(denied("not_approved"));
    });
  });

  describe("キルスイッチ", () => {
    const context = { approval: approve(intent), spentTodayUsdc: 0 };

    it("止めると承認済みの注文も拒否する", () => {
      const { guard, killSwitch } = create(limits);
      killSwitch.engage("first");
      expect(guard.check(intent, context)).toEqual(denied("kill_switch"));
    });

    it("2回止めても最初の理由が残る", () => {
      const { killSwitch } = create(limits);
      killSwitch.engage("first");
      const before = killSwitch.state();
      killSwitch.engage("second");
      expect(killSwitch.state()).toEqual(before);
      expect(before).toMatchObject({ engaged: true, reason: "first" });
    });

    it("名前がなければ解除せず、名前があれば解除する", () => {
      const { guard, killSwitch } = create(limits);
      killSwitch.engage("first");
      expect(() => killSwitch.release(" ")).toThrow();
      expect(killSwitch.state().engaged).toBe(true);
      killSwitch.release("tester");
      expect(guard.check(intent, context)).toEqual({ allowed: true });
    });
  });
}
