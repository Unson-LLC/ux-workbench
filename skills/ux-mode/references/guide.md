# UX Stack の手引き

共通入口は `ux-mode/SKILL.md`、個別スキルは兄弟ディレクトリの `../ux-<name>/SKILL.md`（単独実行は `/ux-<name>`）。
特定製品への登録や常駐実行は含まない。設計上の名前をコマンドと混同しない。
共通の入口が、状況に合う経路と個別スキルを選ぶ。成果どうしの依存、版の管理、変更の伝播を持つ。

## 所有と更新
- 判断原則は `references/principles.md`、共通の選択規則は `ux-mode/SKILL.md`、出力と最低入力の対応は `references/stack.json`、個々の作業契約は各 `../ux-<name>/SKILL.md` が持つ。`legacy` は、上流から下流への並びを示す 1〜24 の番号で、画面の並び順に使う。
- プロジェクトの事実は案件側に保存し、共通スキルには持ち込まない。画面を集めたサービス、知識ベース、デザインツール、ブラウザ等は資料取得・表現・検査の交換可能な手段。各案件で使える手段を明記する。
- 案件ごとに対象 × 役割 × 場面を区切る（例：「承認担当／差戻し再申請」）。同じ `flow` でも別場面の証拠は流用しない。
- 各成果に ID・版・出典と該当箇所・対象・観測/発言/推定の区別・依存先の版・反証条件・検証状態（`Verified` / `Valid` / `Hypothesis` / `Stale` / `Unknown`）・未解決点を保存する。成果は既存仕様の一節でもよい。再開時はこの記録と現在の実物を照合する。

## 経路の選び方（12 Playbooks）
「既存画面を見て」なら `surface-review`。「なぜ使われないか」なら `diagnosis`。前者から後者へ自動で範囲を広げない。「途中から」は経路名ではなく、どの経路でも既存成果を使えること。依頼が複合なら `routes` を複数指定する。

- **ビジュアル造形・視覚 QA 依頼（図解・スライド・LP モック・サムネ・バナー等）：** 過剰に上流（`ux-observe` / `ux-actors`）へ戻らず、`surface-review`（検収）・`touch-up`（造形・軽い直し）・`compare`（参考比較）で即応する。
- **`touch-up` と `redesign` の境目：** `touch-up` は `flow` の代わりに `scope`（変える点・変えない範囲。新規の図解や LP では確定した原稿と構成）を受け取る。`scope` には、操作の順番・画面の移り方・情報の並び・確定や取消の条件・権限がどれも変わらないことを 1 行ずつ書く。1 つでも変わる、または分からないうちは `valid` に入れない（`missing` のまま）。どれかが変わる、または直す途中で流れの不具合が見つかったら `redesign` に切り替える。追加依存（`extra`）があるとき、表面以外の成果が `changed` のとき、または変更が `depends` を伝わって `flow` かその上流が失効したときは、プランナーが軽くせず通常の依存に戻す。`scope` は流れが正しいことの証拠にはならないので、できた `mock` は `depends` に `{"mock":["scope","tokens"]}` と記録する（`redesign` では再利用されない）。通常の依存に戻ったら、案件記録の `routes` も `redesign` に書き換え、以後の再計画で軽い経路へ戻さない。
- **発散フェーズ（開発負荷無視 × 現実仕分け）：** 正本 `references/principles.md`「発散フェーズの適用規則」に従う（`touch-up`・`surface-review` には適用しない）。
- **上流の抜け漏れ検査（`ux-journey` × `ux-objects` × `ux-flow`）：** プランナーの `coverage_check` に `flow` が出たときは、ストーリーマップ（5 時期×3 スライス）・OOUX マトリクス（全オブジェクト×8 ライフサイクル操作×ロール、項目ごとの決める人）・フローとエッジケース 5 種・実在アプリ照合（`ux-reference`）を照合表（例: `examples/coverage1.json`）にまとめ、`scripts/coverage_check.py` が通ってから下流（試作・モック）へ進む。
- **項目と固定値（`attributes`・`fixed_values`）：**
  - 項目には、`set_by`（決める役割の一覧。例 `["管理者"]`）と `where`（決める画面・操作）か、`fixed_reason`（固定にする理由）のどちらか一方を書く。役割はストーリーか操作に出てくる名前を使う。自動で決まる項目は `set_by` を `["システム"]`、`where` を決まる時点にする。
  - 試作ができたら、コードや文に固定で書いた値のうち、業務の判断に関わるもの（一覧・選択肢・分類・担当・連絡先・権限・知らせる条件・判定に使う言葉・印など）を `fixed_values.values` に挙げる。表示件数のような見た目だけの値は書かなくてよい。迷ったら書く。
  - 1 件ごとに、値（`value`。文字・数・真偽値）、見つけた場所（`found_in`）と、設定する項目（`attribute`：`対象.項目`）か `fixed_reason` を書く。固定の理由がある項目を指してもよい。`ref` には洗い出した試作の場所と版を書き、0 件なら `values` を空の一覧にする。
- **固定値の検査はいつ動くか：** 試作が無い段の `coverage_check.py` は `fixed_values` が無くても通り、`not_checked` に「まだ」と出る（0 件とは別）。プランナーの `show_check` に `mock` か `prototype` が出た試作では、見せる前の `show_check.py` が必ず見る（空の `touch-up` と、`show_check.py` 自体の通し忘れは止められない）。渡す照合表の `coverage` に網羅の照合表の場所（渡す照合表から見た相対パス）を書くと、試作後の検査（`--built` と同じ）が動く。網羅の照合表が無ければ `coverage_none_reason` に理由を書き、`fixed_values` を同じ表に書く。このときは `attribute` の代わりに `set_by` と `where` を値ごとに書く（例: `examples/ledger1.json`）。
- **機械が見ないこと：** 固定値の洗い出し漏れ（0 件と書けば通る）、対象・項目や管理する役割の準備の挙げ漏れ、網羅の照合表が「無い」という申告の真偽、理由の中身、`where` の画面が実物にあるか、`ref` が今の版か。`ok` は「書いた表の中に抜けが無い」という意味にとどまる。`ux-inspect` で、人か別の担当が、人が決める項目は実物で設定を変えて反映まで、自動で決まる項目は決まる条件と反映を照らす。
- **業務を作り変える `new-service`：** `extra` に `{"experience":["authority"],"flow":["rules"]}` を加える。ユーザーへの影響が変わる自動化では `automation` と `extend` を併用し同じ追加条件を使う。
- **権限だけが変わる場合：** `extra` に `{"flow":["authority"]}`。表示だけなら依存を増やさない。権限変更で過去の `flow` が不適合なら `changed` に `flow` も入れる。既存 `valid` は入力条件より優先される。
- **判断の原因を問う場合：** `extra` に `{"cause":["rules"]}`。過去ログから判断条件を確定できない場合、仮説のまま運用に移さない。
- **比較参照：** モックの比較に参照が必要な時だけ `compare` を追加。`criterion` は例「異常発見までの時間と誤操作」。新規で `surface` がない時は既存デザイン基準を `tokens` として渡すか、先に `prototype` を作り、その出力を確認して `surface` に割り当てる。
- **決めたことと中身（`ux-probe`・`ux-render` の必須入力）：** `decisions` は前に決めたことの一覧で、1 件ごとに出どころと扱い（入れた画面／後回しの理由と調べた方法／やめると決めた本人の答え）を書く。`content` は実際の業務で扱う種類・件数・画像の表。問いが中身の量に関係しない試作では、件数を減らし、それで確かめられる理由を書けばよい。どちらも `scripts/show_check.py` が読む照合表（例: `examples/ledger1.json`）1 枚にまとめる。`sources` の `ids` は、作る前に元の記録から拾った決定の番号で、`decisions` の `id` と突き合わせる。作った物を見ながら拾うと抜けも写るので、先に拾い、できれば別の担当が拾う。`touch-up` では `scope` が両方を受け持ち、変えない範囲に「決めたことと中身を減らさない」を 1 行書く。照合表が要るのは、プランナーの `show_check` に `mock` か `prototype` が出たとき。`touch-up` でも通常の依存に戻れば出る。
- **`show_check.py` が見ないこと：** 元の記録から拾い漏れた決定、理由の中身、名前の言葉が範囲に合うか、画像が中身に合うか。画像が要らない中身は `media_reason` にそう書く。これらは、作った人とは別の目で確かめる。
- **決定が増えた・変わったとき：** `changed` に `decisions` を入れる。`mock` と `prototype` は作り直しの対象に戻る。照合表を直したら、新しい版として `valid` に入れる。
- **外部入力の定義：** `brief` は依頼目的、`scope` は変える点と変えない範囲、`surface` は評価対象、`task` は検証課題、`question` は試作で決めたい問い、`baseline` と `outcome` は前後の測定。候補に出ても観察機会や実ユーザーがない場合は、検証設計までで保留する。

## 実行と再開（依存解決・変更伝播プランナー）
Python 3 標準ライブラリで実行する（読み取り専用プランナー）：
```bash
python3 scripts/plan.py examples/case2.json
python3 scripts/check.py
python3 scripts/coverage_check.py examples/coverage1.json          # 試作の前
python3 scripts/coverage_check.py examples/coverage1.json --built  # 試作ができた後
python3 scripts/show_check.py examples/ledger1.json
```
- `valid`: 対象範囲で確認済みの成果
- `depends`: 実際に使った入力の記録
- `changed`: 旧版が使えない成果
- `extra`: 今回の設計に必要な追加依存
- 再確認対象は `depends` を下流へ伝播し、必要な作業は目標から上流へ逆引きする。再確認後も有効なら新版の参照を記録して再計画する。
- `candidate_order` は実行命令ではない。`missing` を解決するか該当枝を保留する。各実行後に案件記録を更新し、状態 JSON を再生成するのは担当 AI の役割。
- `depends` に未記載の成果や `valid` に中間成果が無い場合も、`stack.json` の標準 `requires` 依存を推移的に伝播して古い下流の再利用を防ぐ（例：`flow` が `valid` に無くても `ia` 変更で `mock` が失効）。標準以外の追加依存（例：権限変更がメニューにも影響する `ia` ← `authority`）は引き続き `depends` に明示記録する。

## ほかの手段との役割分担
UX Stack は「知識状態・依存解決・反証の骨格」を担う。調査、モデリング、造形、検収に使える専門のスキルや道具が手元にあれば、組み合わせてよい。無くても、各スキルの手順だけで成り立つ。

| UX スキル | 組み合わせると役立つ手段（どれも必須ではない） |
|---|---|
| `ux-mode` | UX・デザイン依頼の第一入口。純粋なコード実装・PR 作業は扱わない |
| `ux-observe` / `ux-actors` / `ux-decision` | 聞き取り、読んでよいと決まっている記録や知識ベース |
| `ux-model` | 状態遷移図 |
| `ux-subtract` | 業務の棚卸し |
| `ux-objects` | 用語集、ドメインモデル |
| `ux-reference` | 実在するアプリの画面を集めたサービス、比較ボード |
| `ux-style` / `ux-render` | ブランドの決まり、デザインシステム |
| `ux-inspect` | 表示と操作の点検表、実際の画面での操作 |

## カタログ（12 Playbooks・19 Skills）
- **discover**: 課題の探索まで → `target`, `cause`, `rules`
- **new-service**: 新規業務の設計まで → `authority`, `experience`, `flow`
- **extend**: 既存機能の追加 → `flow`
- **diagnosis**: 利用上の問題の原因調査まで → `cause`
- **surface-review**: 既存画面の評価のみ → `issues`
- **prototype**: 判断の分かれる一点の試作 → `prototype`
- **redesign**: 画面を具体化 → `mock`
- **touch-up**: 流れを変えない軽い直し・造形 → `mock`（`flow` の代わりに `scope`）
- **automation**: AI 委任の可否と境界 → `authority`
- **field-test**: 既存試作の実ユーザー検証 → `finding`
- **outcome**: 導入効果の確認 → `impact`
- **compare**: 参照事例の比較 → `patterns`

| スキル | 最低入力 | 生成する成果 | 並びの番号 |
|---|---|---|---|
| `ux-observe` | (なし) | `evidence` | [3, 4] |
| `ux-actors` | `evidence` | `context` | [2, 5, 6] |
| `ux-model` | `evidence` | `states` | [7] |
| `ux-decision` | `context`, `states` | `rules` | [8, 9] |
| `ux-diagnose` | `evidence` | `cause` | [9, 10, 11] |
| `ux-frame` | `brief` | `target` | [1, 12] |
| `ux-subtract` | `rules`, `target` | `work` | [13] |
| `ux-delegate` | `work` | `authority` | [14] |
| `ux-journey` | `target`, `context` | `experience` | [10, 15] |
| `ux-objects` | `states` | `objects` | [16] |
| `ux-structure` | `objects`, `experience` | `ia` | [17] |
| `ux-flow` | `ia` | `flow` | [18] |
| `ux-reference` | `criterion` | `patterns` | [20] |
| `ux-style` | `surface` | `tokens` | [21] |
| `ux-probe` | `question`, `decisions`, `content` | `prototype` | [19] |
| `ux-render` | `flow`, `tokens`, `decisions`, `content` | `mock` | [22] |
| `ux-inspect` | `surface` | `issues` | [23] |
| `ux-test` | `surface`, `task` | `finding` | [19, 23] |
| `ux-measure` | `target`, `baseline`, `outcome` | `impact` | [24] |
