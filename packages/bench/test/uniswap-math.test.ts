import { describe, expect, it } from "vitest";
import { diffBps } from "../src/lib/uniswap-math.js";

describe("diffBps", () => {
  it("1% 高ければ 100bps", () => {
    expect(diffBps(101, 100)).toBeCloseTo(100);
  });
});
