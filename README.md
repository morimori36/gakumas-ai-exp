# 学習実験データ

このリポジトリは学習実験の閲覧用スナップショットです。ダッシュボードは GitHub Pages のリポジトリトップで閲覧できます。

| ファイル | 内容 |
| --- | --- |
| [data/experiments.json](data/experiments.json) | スキーマ版、スナップショット生成日時（UTC）、実験一覧、評価行、行動集計 |
| [data/evaluations.csv](data/evaluations.csv) | 実験・方策・評価種別・行動数・ケース別の評価集計 |
| [data/behavior.csv](data/behavior.csv) | 育成のケース・週・行動カテゴリ別の件数 |

## 分析時の読み方

- JSON の `schema_version` は `1`。CSV は UTF-8 のヘッダー付きで、各行は JSON の対応する配列の1要素です。欠損値は JSON では `null`、CSV では空欄です。
- `experiment` は実験一覧の `id` に対応します。Phase 8 の公開 ID はスナップショット内で採番します。
- `policy` は育成（`cultivation`）、レッスン（`lesson`）、中間試験（`midterm`）、最終試験（`final`）です。`steps` は累積学習行動数、`n` はケース内の評価試行数です。
- スコアは育成の場合、不合格を 0 点に含めたプロデュース評価値です。他の方策ではステージの生得点です。率は 0〜1、`p05` と `p95` はそれぞれ 5% 点と 95% 点です。
- Phase 8 の `validation` は途中・標準評価、`holdout` は最終テストです。`validation` の `scale` で標準規模（`standard`）と途中規模（`intermediate`）を区別します。実際の試行数は `n` を参照してください。
- Phase 7 の `historical_validation` は保存点評価、`historical_main` は主評価、`historical_diagnostic` は凍結モデルの到達条件診断です。Phase 7 育成の途中評価は虹・虹＋混合、主評価は虹／虹＋ごとに各 384 試行です。Phase 7 と Phase 8 の比較は試行条件の異なる記述統計です。
- 行動集計は Phase 8 の最新 validation と Phase 7 の主評価を対象とします。`selected` は実際の選択数、`legal` はカテゴリ内の候補ごとの合法回数の合計です。Phase 7 の合法回数は欠損です。行動カテゴリはレッスン・授業・支給・相談・おでかけ・休むです。

ChatGPT・Codex に渡す場合は、リポジトリの Raw URL `https://raw.githubusercontent.com/<owner>/gakumas-ai-exp/main/data/experiments.json` または Pages の `data/experiments.json` を指定してください。公開コミットの SHA を `main` の代わりに使うと参照する版を固定できます。
