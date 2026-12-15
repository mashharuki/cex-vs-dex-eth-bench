# cex-vs-dex-eth-bench

同じ金額（既定 1,000 USDC）の ETH を、CEX（Binance の ETH/USDC 板）と DEX（Base 上の Uniswap v3 WETH/USDC プール）で買う場合の見積もりを比べる計測用コードです。

Qiita「botter/AI投資 Advent Calendar 2026」の記事のために作っています。

- 読み取り専用です。発注もトランザクション送信もしません。
- 秘密鍵、APIキー、実資金は使いません。
- 数字は取得した時点の値です。投資助言ではありません。

## 必要なもの

- Node.js 22 以上
- pnpm 10

## セットアップ

```bash
pnpm install
cp .env.example .env   # 任意。未設定でも既定値で動きます
```

## 使い方

### Binance の板から成行買いをシミュレーション

```bash
pnpm binance
```

`data-api.binance.vision` の `GET /api/v3/depth`（APIキー不要の市場データ専用URL）で ETHUSDC の板を1回取り、売り板を上から食べたときの次の値を表示します。

- 平均約定価格と、最良売り気配からのスリッページ（bps）
- テイカー手数料（`BINANCE_TAKER_FEE_BPS`、既定 10bps）を引いたあとの ETH 量と実効価格
- 仲値との差（bps）と、APIの応答時間

テイカー手数料の率はアカウントや時期で変わるので、記事を書く日に Binance の公式ページで確認して `.env` に入れてください。

### Base の Uniswap v3 QuoterV2 で見積もり

```bash
pnpm uniswap
```

Base 本番の QuoterV2 `quoteExactInputSingle` を `eth_call` で呼び、USDC → WETH の見積もりを手数料ティア（0.01% / 0.05% / 0.3% / 1%）ごとに表示します。

- 受け取れる ETH 量と実効価格（プール手数料込み）
- プールの現在価格（`slot0` の `sqrtPriceX96` から計算）との差（bps）
- QuoterV2 が返す `gasEstimate` と、その時点のガス価格で換算した L2 ガス代（USD）
- Quoter の応答時間

QuoterV2 は view 関数ではなく、スワップを実行してから revert して結果を返す作りです（Uniswap 公式ドキュメント: "rely on state-changing calls designed to be reverted to return the desired data."）。そのため viem の `readContract` ではなく `simulateContract` で戻り値を受け取っています。

## 使っているアドレス（Base 本番、chain ID 8453）

| 名前               | アドレス                                     |
| ------------------ | -------------------------------------------- |
| UniswapV3Factory   | `0x33128a8fC17869897dcE68Ed026d694621f6FDfD` |
| QuoterV2           | `0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a` |
| SwapRouter02       | `0x2626664c2603336E57B271c5C0b26F421741e481` |
| WETH               | `0x4200000000000000000000000000000000000006` |
| USDC（ネイティブ） | `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` |

2026-12-15 に [Uniswap v3 Base Deployments](https://developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments) と [Circle の USDC Contract Addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) で確認しました。

## 開発用コマンド

```bash
pnpm typecheck   # 型チェック
pnpm lint        # Biome で lint と format のチェック
pnpm format      # Biome で自動修正
pnpm test        # Vitest（板の計算、価格の換算、ABIのセレクタ）
```

## わかっている制約と今後

- Uniswap 側のガス代は L2 の実行ガスだけで、Base の L1 データ手数料は含みません。
- `https://mainnet.base.org` は公開エンドポイントで混みやすいので、1分おきに回すときは自分の RPC を `BASE_RPC_URL` に設定してください。
- 次の予定: 1分おきの記録ループ（100 / 1,000 / 10,000 USDC を CSV へ）、Binance Spot Testnet での発注体験、anvil で Base をフォークした swap と意図的な revert。

## 参考

- [Binance Market Data Only URLs](https://developers.binance.com/en/docs/products/spot/faqs/market_data_only)
- [Uniswap v3 SDK Quoting ガイド](https://developers.uniswap.org/docs/sdks/v3/guides/swapping/quoting)
- [viem simulateContract](https://viem.sh/docs/contract/simulateContract)
