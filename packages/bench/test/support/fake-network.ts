/**
 * 外部API（Binance、CoinGecko、Base の JSON-RPC）と時計を固定する preload。
 * `tsx --import` で計測スクリプトの前に読み込むと、何回動かしても同じ出力になる。
 * FAKE_NETWORK=degraded のときは、失敗の経路（HTTP エラーと revert）も通す。
 */
import { appendFileSync } from "node:fs";
import {
  decodeFunctionData,
  encodeFunctionResult,
  parseAbi,
  zeroAddress,
} from "viem";

const degraded = process.env.FAKE_NETWORK === "degraded";

const FIXED_NOW = Date.parse("2026-01-02T03:04:05.678Z");
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(FIXED_NOW);
    else super(...(args as [number]));
  }
  static override now() {
    return FIXED_NOW;
  }
}
globalThis.Date = FixedDate as DateConstructor;
performance.now = () => 0;

const abi = parseAbi([
  "function getPool(address tokenA, address tokenB, uint24 fee) view returns (address)",
  "function slot0() view returns (uint160, int24, uint16, uint16, uint16, uint8, bool)",
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256, uint160, uint32, uint256)",
]);

const POOL = "0x1111111111111111111111111111111111111111";
// WETH/USDC で 3,000 USDC/ETH 前後になる sqrtPriceX96
const SQRT_PRICE_X96 = 4339505179874779489431521n;

function ethCall(data: `0x${string}`) {
  const call = decodeFunctionData({ abi, data });
  if (call.functionName === "getPool") {
    // 1% のティアは「プールなし」にする
    return encodeFunctionResult({
      abi,
      functionName: "getPool",
      result: call.args[2] === 10000 ? zeroAddress : POOL,
    });
  }
  if (call.functionName === "slot0") {
    return encodeFunctionResult({
      abi,
      functionName: "slot0",
      result: [SQRT_PRICE_X96, 0, 0, 0, 0, 0, true],
    });
  }
  const { amountIn, fee } = call.args[0];
  if (degraded && fee === 3000) return undefined;
  const ethOut =
    (amountIn * 10n ** 12n * BigInt(1_000_000 - fee)) / 3_000_000_000n;
  return encodeFunctionResult({
    abi,
    functionName: "quoteExactInputSingle",
    result: [ethOut, SQRT_PRICE_X96, 2, 120_000n],
  });
}

// テストが呼び出しの種類を確かめられるように、要求を1行ずつ残す
const logRequest = (line: string) => {
  const file = process.env.FAKE_REQUEST_LOG;
  if (file) appendFileSync(file, `${line}\n`);
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.pathname === "/api/v3/depth") {
    logRequest(`${init?.method ?? "GET"} ${url.pathname}`);
    if (degraded) return json({ code: 0, msg: "restricted, region" }, 451);
    return json({
      lastUpdateId: 42,
      bids: [["2999.00", "5.0"]],
      asks: [
        ["3001.00", "0.2"],
        ["3002.00", "1.0"],
        ["3005.00", "0.5"],
      ],
    });
  }
  if (url.pathname.endsWith("/simple/price")) {
    if (degraded) return json({ error: "invalid key" }, 401);
    return json({
      ethereum: { usd: 3000.5, last_updated_at: 1_767_323_000 },
      "usd-coin": { usd: 0.9998 },
    });
  }
  const body = input instanceof Request ? await input.text() : init?.body;
  const rpc = JSON.parse(String(body)) as {
    id: number;
    method: string;
    params?: [{ data: `0x${string}` }];
  };
  logRequest(rpc.method);
  const reply = (result: unknown) =>
    json({ jsonrpc: "2.0", id: rpc.id, result });
  if (rpc.method === "eth_blockNumber") return reply("0x1234567");
  if (rpc.method === "eth_gasPrice") return reply("0x989680");
  if (rpc.method === "eth_call" && rpc.params) {
    const result = ethCall(rpc.params[0].data);
    if (result !== undefined) return reply(result);
    return json({
      jsonrpc: "2.0",
      id: rpc.id,
      error: { code: 3, message: "execution reverted: STF" },
    });
  }
  throw new Error(`fake-network: 想定外の呼び出し ${rpc.method}`);
};
