# CLAUDE.md

このリポジトリで作業するときの前提とルールです。返答やコメント、ドキュメントは日本語で書いてください。

## 目的

Qiita「botter/AI投資 Advent Calendar 2026」（12/25 公開）の記事「スマコンエンジニアが初めてbotを作ったら『約定』の意味が違った ── CEXとDEXで同じ1,000ドル分のETHを買ってみた」の計測用コードです。

- 比べるもの: Binance の ETH/USDC 板（CEX）と、Base 本番の Uniswap v3 WETH/USDC プール（DEX）
- 記事で見せたいのは「どちらが得か」ではなく、価格の聞き方・コストの内訳・「約定した」の意味という仕組みの違いです。利益や戦略の話にはしません。
- 記事に載せる数字はこのリポジトリで計測したものだけにします。

## 絶対に守ること

- 実資金は使わない。本番での発注、本番へのトランザクション送信、署名をするコードは書かない。
- 秘密鍵、ニーモニック、APIキーをコードやコミットに入れない。`.env` はコミットしない（`.gitignore` 済み）。
- 発注体験は Binance Spot Testnet（資金はすべて仮想）と、anvil で Base 本番をフォークした手元環境だけで行う。テストネット用のキーも `.env` で渡し、`.env.example` には空欄で書く。
- 本番から読むのは公開APIと `eth_call` だけにする。
- Quoter は「実行してから revert する」作りで、公式ドキュメントでもオンチェーンから呼ぶべきでないとされている。bot 側から `eth_call`（viem の `simulateContract`）で読むだけにする。

## 技術スタック

- Node.js 22 以上、pnpm 10、TypeScript（strict、ESM、`module: NodeNext`）
- viem（チェーンとのやりとり）、tsx（スクリプト実行）、Biome（lint と format）、Vitest（テスト）
- `.env` は `process.loadEnvFile` で読み込む（dotenv は入れない）。計測の設定は `packages/bench/src/lib/config.ts` に集める。

## コマンド

```bash
pnpm install
pnpm binance     # Binance の板から NOTIONAL_USDC 分の成行買いをシミュレーション
pnpm uniswap     # Base の QuoterV2 で USDC→WETH を手数料ティアごとに見積もり
pnpm record      # 両方を1回計測して data/<UTCの日付>.csv に追記（GitHub Actions が1時間おきに実行）
pnpm summarize   # data/*.csv を集計して data/SUMMARY.md に書く
pnpm bot         # 読み取り専用の bot で価格を1回表示
pnpm types       # schemas/ から packages/types を生成
pnpm build       # packages/*/src と apps/*/src を dist/ に出力（ビルド確認用）
pnpm typecheck   # 型チェック
pnpm lint        # Biome のチェック
pnpm format      # Biome で自動修正
pnpm test        # Vitest
```

変更したら、コミット前に `pnpm format && pnpm lint && pnpm typecheck && pnpm test` を通してください。

プルリクエストでは `.github/workflows/ci.yml` がビルド、Biome と型チェック、テスト、Trivy（SCA）、Semgrep（SAST）を回します。CI では外部APIを呼ばず、Secrets も使わない。

ワークフローのアクションは `.github/workflows/actions.lock`（`gh actions-lock`）でコミットを固定している。ワークフローを足したり `uses:` を変えたりしたら、`gh actions-lock` を実行して lockfile も同じコミットに入れる（CI の「actions.lock の検査」が `--verify` で確認する）。

## ディレクトリ構成

pnpm workspace のモノレポ。コマンドはルートで実行する（`.env` と `data/` はルートから読み書きする）。

```
packages/bench/src/
  binance-depth.ts    Binance の板を1回取って成行買いをシミュレーション
  uniswap-quote.ts    Uniswap v3 の見積もりとガス代を1回取る
  record.ts           両方を1回計測して CSV に追記（定期実行用）
  summarize.ts        CSV を集計して SUMMARY.md を書く
  lib/
    config.ts         環境変数の読み込みと既定値
    record-rows.ts    CSV の列と1行の組み立て（純粋関数）
    summary.ts        集計（純粋関数）
    orderbook.ts      板を上から食べる計算とテイカー手数料（純粋関数）
    uniswap-math.ts   基準価格との差（bps）の計算（純粋関数）
packages/bench/test/  純粋関数のテストと、スクリプトの出力を固定するテスト
packages/feeds/src/
  binance.ts          Binance の板の取得
  coingecko.ts        CoinGecko の価格の取得
  uniswap/            Base 本番のアドレスと ABI、価格の換算、見積もりの読み取り
packages/guard/       発注ガードとキルスイッチのインターフェースと契約テスト（実装はまだない）
packages/types/       schemas/ から生成した型（手で直さない）
apps/bot/             読み取り専用の bot
schemas/              戦略ファイルと試行記録の JSON Schema
config/               goal.yaml と limits.yaml の雛形
research/             schemas/ で記録を検査する Python（uv workspace）
```

- 計算は純粋関数に分けて、ネットワークなしでテストできるようにする。
- `packages/bench/src/*.ts` はデータの取得の呼び出しと表示だけを受け持つ。
- 取得は `packages/feeds` に置く。feeds は環境変数を読まず、引数で受け取る。
- `config/` の値と採点ルールは人が決める。Claude は数値を入れない。

## アドレスと外部API

- アドレスは `packages/feeds/src/uniswap/base.ts` にまとめ、確認元のURLと確認日をコメントに残す。新しく足すときも公式ドキュメントで確認してから書く（記憶や検索結果の要約から書かない）。
  - Uniswap v3: https://developers.uniswap.org/docs/protocols/v3/deployments/v3-base-deployments
  - USDC: https://developers.circle.com/stablecoins/usdc-contract-addresses
- Binance の市場データは `https://data-api.binance.vision`（APIキー不要の市場データ専用URL）を使う。
- CoinGecko は Pro API（`https://pro-api.coingecko.com/api/v3`、ヘッダー `x-cg-pro-api-key`）の `/simple/price` を基準価格として使う。キーは `COINGECKO_API_KEY`（GitHub では Secret）で渡し、未設定や失敗でも他の計測は止めない。
- ライブラリやAPIの使い方は、書く前に公式ドキュメントで現行の書き方を確認する。

## 計測データの扱い

- 記録の出力は `data/` に置く。main では `data/` をコミットしない（`.gitignore` 済み）。
- 定期計測は `.github/workflows/record.yml`（1時間おき）が回し、CSV と SUMMARY.md を `measurements` ブランチ（main と履歴を共有しない orphan ブランチ）に積む。手元で集計するときは `git worktree add data measurements` で取り出す。
- 1回の計測は Base のブロック番号を1つ決めて、その回の Uniswap の読み取りはすべてそのブロックに固定する。
- 失敗した取得も `status=error` の行として残す（欠測の理由を記事で説明できるようにするため）。
- 1行ごとに取得時刻（UTC、ISO 8601）、ブロック番号、サイズ（100 / 1,000 / 10,000 USDC）、応答時間を必ず入れる。あとから時間帯やサイズで比べられるようにするため。
- 数値は計測した時点の値です。記事では期間と条件を明記し、手数料率やガス代は変わることを断る。

## 計算上の注意

- Uniswap 側のガス代は L2 の実行ガス（`gasEstimate × gasPrice`）だけで、Base の L1 データ手数料は含まない。含める場合は別途計算し、記事でもどちらかを明記する。
- Binance のテイカー手数料は `BINANCE_TAKER_FEE_BPS` で渡す。率はアカウントや時期で変わるので、記事を書く日に公式ページで確認する。
- 板の計算と表示は Number で行う（記事用の表示値なので十分）。オンチェーンの量（wei、USDC の最小単位）は bigint のまま扱い、表示の直前に変換する。
- Binance Spot Testnet の板は本番と別物なので、コストの比較には使わない。発注体験（応答時間と返ってくる状態）にだけ使う。

## 今後の予定

1. ~~定期記録（3サイズ、CSV）~~ GitHub Actions で1時間おきに実施中
2. Binance Spot Testnet での成行注文と応答時間の計測
3. anvil で Base をフォークし、SwapRouter02 での swap と、`amountOutMinimum` を厳しくした意図的な revert

## Git の運用

- main へ直接 push しない。ブランチを切ってプルリクエストを出し、マージは Haruki が行う。
- コミットメッセージは日本語でよい。
