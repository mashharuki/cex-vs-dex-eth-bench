import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "../../..");

describe("bot", () => {
  it("読み取りの呼び出しだけで価格を表示する", () => {
    const cwd = mkdtempSync(join(tmpdir(), "bot-"));
    const log = join(cwd, "requests.log");
    const result = spawnSync(
      process.execPath,
      [
        join(root, "node_modules/tsx/dist/cli.mjs"),
        "--import",
        join(root, "packages/bench/test/support/fake-network.ts"),
        join(import.meta.dirname, "../src/main.ts"),
      ],
      {
        cwd,
        env: { PATH: process.env.PATH, FAKE_REQUEST_LOG: log },
        encoding: "utf8",
      },
    );
    const requests = new Set(readFileSync(log, "utf8").trim().split("\n"));
    rmSync(cwd, { recursive: true, force: true });

    expect(result.status).toBe(0);
    const output = JSON.parse(result.stdout);
    expect(output.mode).toBe("read_only");
    expect(output.binance).toEqual({ bestBid: 2999, bestAsk: 3001 });
    expect(output.uniswapV3Base[1]).toMatchObject({ fee: 500 });
    expect(output.uniswapV3Base[1].spot).toBeCloseTo(3000, 0);
    expect(requests).toEqual(new Set(["GET /api/v3/depth", "eth_call"]));
  });
});
