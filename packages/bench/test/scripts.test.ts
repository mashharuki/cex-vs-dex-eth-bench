import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// 4つの計測スクリプトを固定ネットワークで実際に起動し、出力が変わっていないことを確かめる。
// 出力を意図して変えたときは `pnpm test -u` でスナップショットを更新する。
const root = resolve(import.meta.dirname, "../../..");
const tsx = join(root, "node_modules/tsx/dist/cli.mjs");
const fake = join(import.meta.dirname, "support/fake-network.ts");
const src = join(import.meta.dirname, "../src");
const snapshots = join(import.meta.dirname, "__snapshots__");

describe.each(["normal", "degraded"])("計測スクリプトの出力（%s）", (mode) => {
  let cwd: string;
  const run = (script: string) =>
    spawnSync(
      process.execPath,
      [tsx, "--import", fake, join(src, `${script}.ts`)],
      {
        // .env のない場所で動かす。PATH 以外の環境変数は引き継がない
        cwd,
        env: {
          PATH: process.env.PATH,
          FAKE_NETWORK: mode,
          COINGECKO_API_KEY: "dummy",
        },
        encoding: "utf8",
      },
    );

  beforeAll(() => {
    cwd = mkdtempSync(join(tmpdir(), "bench-"));
  });
  afterAll(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  it("record が同じ CSV と表示を出す", async () => {
    const result = run("record");
    expect(result.status).toBe(0);
    await expect(result.stdout).toMatchFileSnapshot(
      join(snapshots, `${mode}-record.txt`),
    );
    await expect(
      readFileSync(join(cwd, "data/2026-01-02.csv"), "utf8"),
    ).toMatchFileSnapshot(join(snapshots, `${mode}-record.csv`));
  });

  it("summarize が同じ集計を出す", async () => {
    expect(run("summarize").status).toBe(0);
    await expect(
      readFileSync(join(cwd, "data/SUMMARY.md"), "utf8"),
    ).toMatchFileSnapshot(join(snapshots, `${mode}-summary.md`));
  });

  it("binance-depth と uniswap-quote が同じ表示を出す", async () => {
    const binance = run("binance-depth");
    const uniswap = run("uniswap-quote");
    // 失敗時はスタックトレースのうち、エラーの行だけを比べる
    const error = binance.stderr.match(/^Error: .*$/m)?.[0] ?? "";
    await expect(
      `${binance.status}\n${binance.stdout}${error}\n${uniswap.status}\n${uniswap.stdout}`,
    ).toMatchFileSnapshot(join(snapshots, `${mode}-cli.txt`));
  });
});
