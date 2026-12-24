import { getAbiItem, toFunctionSelector } from "viem";
import { describe, expect, it } from "vitest";
import { quoterV2Abi } from "../src/uniswap/base.js";

describe("quoterV2Abi", () => {
  it("quoteExactInputSingle のセレクタが QuoterV2 の 0xc6a5026a と一致する", () => {
    const item = getAbiItem({
      abi: quoterV2Abi,
      name: "quoteExactInputSingle",
    });
    expect(toFunctionSelector(item)).toBe("0xc6a5026a");
  });
});
