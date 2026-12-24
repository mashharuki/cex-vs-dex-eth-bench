import type { Address } from "viem";

/**
 * Base 本番（chain ID 8453）のアドレス。
 * - Uniswap v3: https://developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments
 * - USDC（Circle 発行のネイティブ USDC）: https://developers.circle.com/stablecoins/usdc-contract-addresses
 * 2026-12-15 に上の公式ページで確認。
 */
export const BASE_ADDRESSES = {
  uniswapV3Factory: "0x33128a8fC17869897dcE68Ed026d694621f6FDfD",
  quoterV2: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a",
  swapRouter02: "0x2626664c2603336E57B271c5C0b26F421741e481",
  weth: "0x4200000000000000000000000000000000000006",
  usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
} as const satisfies Record<string, Address>;

// 暗号資産・ステーブルコインのデシマル数
export const WETH_DECIMALS = 18;
export const USDC_DECIMALS = 6;

/** Uniswap v3 の手数料ティア（単位は 1/1,000,000）。100 = 0.01%, 500 = 0.05% */
export const FEE_TIERS = [100, 500, 3000, 10000] as const;

// Uniswap v3 の QuoterV2 コントラクト ABI
export const quoterV2Abi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "fee", type: "uint24" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "sqrtPriceX96After", type: "uint160" },
      { name: "initializedTicksCrossed", type: "uint32" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
] as const;

// Uniswap v3 の Factory コントラクト ABI
export const factoryAbi = [
  {
    type: "function",
    name: "getPool",
    stateMutability: "view",
    inputs: [
      { name: "tokenA", type: "address" },
      { name: "tokenB", type: "address" },
      { name: "fee", type: "uint24" },
    ],
    outputs: [{ name: "pool", type: "address" }],
  },
] as const;

export const poolAbi = [
  {
    type: "function",
    name: "slot0",
    stateMutability: "view",
    inputs: [],
    outputs: [
      { name: "sqrtPriceX96", type: "uint160" },
      { name: "tick", type: "int24" },
      { name: "observationIndex", type: "uint16" },
      { name: "observationCardinality", type: "uint16" },
      { name: "observationCardinalityNext", type: "uint16" },
      { name: "feeProtocol", type: "uint8" },
      { name: "unlocked", type: "bool" },
    ],
  },
] as const;
