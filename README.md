# cex-vs-dex-eth-bench

同じ金額（既定 1,000 USDC）の ETH を、CEX（Binance の ETH/USDC 板）と DEX（Base 上の Uniswap v3 WETH/USDC プール）で買う場合の見積もりを比べる計測用コードです。

Qiita「botter/AI投資 Advent Calendar 2026」の記事のために作っています。

- 読み取り専用です。発注もトランザクション送信もしません。
- 秘密鍵、APIキー、実資金は使いません。
- 数字は取得した時点の値です。投資助言ではありません。

## 構成

pnpm workspace のモノレポです。コマンドはリポジトリのルートで実行します（`.env` と `data/` もルートに置きます）。

| 場所              | 中身                                                                   |
| ----------------- | ---------------------------------------------------------------------- |
| `packages/bench/` | 計測コードとテスト                                                     |
| `packages/feeds/` | 価格と板の取得（読み取りだけ）                                         |
| `packages/guard/` | 発注ガードとキルスイッチのインターフェースと契約テスト。実装はまだない |
| `packages/types/` | `schemas/` から生成した型。`pnpm types` で作り直す                     |
| `apps/bot/`       | 読み取り専用の bot。`pnpm bot` で価格を1回表示する                     |
| `schemas/`        | 戦略ファイルと試行記録の JSON Schema                                   |
| `config/`         | 目標と上限の雛形。値は人が決める                                       |
| `research/`       | `schemas/` で記録を検査する Python（uv workspace）                     |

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

### 定期計測（GitHub Actions）

`.github/workflows/record.yml` が1時間おきに `pnpm record` と `pnpm summarize` を実行し、結果を `measurements` ブランチに保存します。手元の PC を起動しておく必要はありません。

- 1回の計測で、Binance は 100 / 1,000 / 10,000 USDC の3サイズ、Uniswap は4つの手数料ティア × 3サイズを記録します。
- CSV は UTC の日付ごとのファイル（`2026-12-18.csv` など）です。集計は `SUMMARY.md` に出ます。
- Uniswap の読み取りは、その回に取得した Base のブロック番号に固定しています。
- 取得に失敗した回も `status=error` の行として残します。
- GitHub のスケジュール実行は混雑時に遅れたり飛ばされたりします。間隔は目安です。
- 手動で回すときは Actions の「計測（CEX vs DEX）」から Run workflow を押します。

#### 自分の RPC を使う場合（任意）

Settings → Secrets and variables → Actions → New repository secret で、名前 `BASE_RPC_URL`、値に RPC の URL を登録します。未登録なら公開エンドポイントを使います。URL にキーが含まれることが多いので、コードや `.env.example` には書かないでください。

#### CoinGecko の価格を基準として記録する（任意）

CoinGecko Pro API（Analyst などの有料プラン）のキーを Secret に登録すると、各回で CoinGecko の ETH 価格（ETH/USD を USDC/USD で割った USDC 建て）も取り、各行に「CoinGecko 比で何 bps 不利か」を入れます。

- Settings → Secrets and variables → Actions → New repository secret で、名前 `COINGECKO_API_KEY`、値に API キーを登録します。
- 未登録やキーの期限切れのときは CoinGecko の列が空になるだけで、Binance と Uniswap の計測は続きます（失敗した回は `venue=coingecko` の `status=error` 行が残ります）。
- キーはヘッダー（`x-cg-pro-api-key`）で送り、ログや CSV には出しません。

#### 手元で回す場合

```bash
pnpm record      # 1回計測して data/ に追記
pnpm summarize   # data/SUMMARY.md を作る
```

#### CSV の主な列

| 列                                 | 意味                                                             |
| ---------------------------------- | ---------------------------------------------------------------- |
| `run_id`                           | その回の開始時刻（同じ回の行をまとめる）                         |
| `venue`                            | `binance` か `uniswap_v3_base`                                   |
| `size_usdc` / `fee_tier`           | サイズと Uniswap の手数料ティア                                  |
| `status` / `error`                 | `ok`、`partial`（板が足りない）、`error` と理由                  |
| `base_block` / `binance_update_id` | Base のブロック番号と Binance 板の ID                            |
| `eth_out` / `effective_price`      | 受け取れる ETH と実効価格（手数料込み、ガス代抜き）              |
| `vs_ref_bps`                       | 自分の基準価格（Binance は仲値、Uniswap はプール価格）比のコスト |
| `all_in_vs_binance_mid_bps`        | 同じ回の Binance 仲値比のコスト。Uniswap は L2 ガス代込み        |
| `latency_ms`                       | API または Quoter の応答時間                                     |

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
pnpm build       # packages/*/src と apps/*/src を dist/ に JavaScript として出力（ビルドできるかの確認用）
pnpm typecheck   # 型チェック
pnpm lint        # Biome で lint と format のチェック
pnpm format      # Biome で自動修正
pnpm test        # Vitest（計算、ABIのセレクタ、スクリプトの出力の固定、ガードの契約）
pnpm types       # schemas/ から packages/types を生成
```

### 記録の検査（Python）

[uv](https://docs.astral.sh/uv/) が必要です。

```bash
uv run --project research python -m validator trial schemas/examples/trial.json
uv run --project research python -m unittest discover -s research/validator/tests
```

## CI

`.github/workflows/ci.yml` が、main へのプッシュとプルリクエストのたびに次のジョブを回します。外部APIへの計測はせず、Secrets も使いません。

| ジョブ                 | 中身                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------- |
| actions.lock の検査    | `gh actions-lock --verify`（ワークフローと lockfile のずれを見る）                    |
| ビルド                 | `pnpm build`                                                                          |
| リンター・構文チェック | `biome ci .` と `pnpm typecheck`                                                      |
| テスト                 | `pnpm test`                                                                           |
| 記録の検査（Python）   | `research/` の unittest                                                               |
| SCA（Trivy）           | `trivy fs`（依存の脆弱性、秘密情報、設定ミス）。修正版がある HIGH / CRITICAL で失敗   |
| SAST（Semgrep）        | Semgrep Registry の `p/default`、`p/typescript`、`p/github-actions`。検出があれば失敗 |

Trivy と Semgrep の結果は SARIF として Security タブの Code scanning にも送ります（公開リポジトリなので無料）。

### アクションの固定（workflow lockfile）

ワークフローが使うアクションのコミットは `.github/workflows/actions.lock` に記録し、実行時はそのコミットから取得されます。アクションを足したり上げたりしたときは、同じコミットで lockfile も更新してください。

```bash
gh extension install github/gh-actions-lock --pin v0.4.0
gh actions-lock                 # すべてのワークフローを lockfile に登録・更新
gh actions-lock --verify        # ずれがないかの確認（CI でも実行）
gh actions-lock --relock        # lockfile を作り直す
```

アクションの更新は Dependabot（`.github/dependabot.yml`）が PR を出し、そのとき lockfile も一緒に更新されます。

## わかっている制約と今後

- Uniswap 側のガス代は L2 の実行ガスだけで、Base の L1 データ手数料は含みません。
- `https://mainnet.base.org` は公開エンドポイントで混みやすいので、1分おきに回すときは自分の RPC を `BASE_RPC_URL` に設定してください。
- 次の予定: Binance Spot Testnet での発注体験、anvil で Base をフォークした swap と意図的な revert。

## 参考

- [Binance Market Data Only URLs](https://developers.binance.com/en/docs/products/spot/faqs/market_data_only)
- [Uniswap v3 SDK Quoting ガイド](https://developers.uniswap.org/docs/sdks/v3/guides/swapping/quoting)
- [viem simulateContract](https://viem.sh/docs/contract/simulateContract)
