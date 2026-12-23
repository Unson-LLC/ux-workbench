# 案件（case）の形と、道具の公開API

この文書が、案件を書く人（人とAI）と、組み立て済みHTMLを取り込む埋め込み先の、両方の正本です。
埋め込みの通信は [embedding.md](embedding.md)、UX Stack の中身と取り込み方は [ux-stack.md](ux-stack.md) に分けています。

## 1. ファイル構成

```text
bin/ux-workbench.js        CLI の入口
skills/ux-*/               UX Stack。能力19、経路12、判断原則、検査の唯一の正本。画面もここから読む
skills/ux-workbench/       案件を作るAI向けの手引き
src/board/                 ブラウザで動く盤面。題材を一切知らない
  plan.js  checks.js       UX Stack の Python と同じ計算（試験で一致を確かめる）
  work.js                  案件の状態、変更の影響、依頼文、取り込み、検査（DOMを使わない）
  views.js                 成果物の見せ方
  options.js               画面案の工程
  lap.js                   まず1周。渡す、答える、選ぶ、1枚の4つの画面と、1枚の中身
  road.js                  道のり。段階、項目、4つの説明
  app.js  store.js         つながりの図と操作、ブラウザ内の保存
  roadmap.ja.json          段階の分け方と、項目ごとの「何のため」「要る情報」
  samples.ja.json          まだ無い項目に出す、架空の見本
  shapes.json              成果ごとの、書き方の見本
  labels.ja.json           日本語の名前
src/lap/                   「まず1周」の案の画面のひな形（動きと部品）
src/engine/                0.1 の形の案件を開く道具と、共通の部品（判断、保存先）
src/cli/                   init / check / build / serve / mcp / import / skills / upgrade
  folder.js                案件フォルダの読み書き。serve と mcp は、ここだけを通って書く
  serve.js  live.*         手元の画面。案件の画面を枠に入れ、フォルダとつなぐ
  start.js  start*.*       入口の画面
  draft.js                 「まず1周」の下書きをまとめて入れる口と、案の質の検査
  guide.js                 会話に出す道のりの案内
  connect.js  presence.js  AIごとのつなぎ方と、いまだれが開いているかの札
  mcp.js                   AIの口
src/index.js               Node から使う公開API
scripts/stack/             UX Stack の取り込みと、公開用に直す決まり
templates/basic/           init のひな形
examples/<name>/           見本の案件（pickup-change は「まず1周」、bike-shop は道のりの先まで）
test/cases-0.1/           0.1 の形の案件。見本ではなく、古い案件が開けて移せることの試験だけに使う
```

案件は1フォルダです。

```text
my-case/
  case.json                経路と、成果物の版
  assets/                  省略可。成果物が使う画像と HTML
  board.json               省略可。画面案。事実、範囲、問いと案
  screen.js  screen.css    board.json があるとき必須。案の画面
```

`npx @unson/ux-workbench build my-case -o out.html` が、道具と案件を1つのHTMLにまとめます。
出来たHTMLは外部と通信しません（CSPでも止めています）。

## 2. case.json（盤面）

知らない項目は `check` がエラーにします。文字列はただの文字として描かれ、HTMLは効きません。

```jsonc
{
  "schema": "uxw.case/2",
  "id": "bike-shop",               // 保存の単位。英小文字・数字・ハイフン、40文字まで
  "version": "2",                  // 文字列。成果物か画面案を変えたら上げる
  "title": "予約の変更",
  "routes": ["redesign"],          // UX Stack の経路。1つ以上
  "extra": { "flow": ["authority"] },   // 省略可。この案件だけ、先に要る成果を足す
  "extraReason": "…",              // extra があるとき必須
  "memo": { "states": "…" },       // 省略可。成果 → 人のメモ
  "asks": { "authority": [ /* 2.3 */ ] },   // 省略可。成果 → 人への問いと答え
  "artifacts": {
    "states": {                    // 鍵は UX Stack の成果の名前
      "versions": [{               // 古い版から順。消さずに足す
        "v": 1,
        "at": "2026-12-16",
        "by": { "kind": "ai", "name": "AI（下書き）" },   // human / ai / tool
        "state": "Hypothesis",
        "content": { "view": "states", "…": "…" },
        "inputs": { "evidence": 1 },   // 使った成果と、その版
        "basis": ["何をもとにしたか"],
        "overturn": ["これが違えば覆る"],
        "open": ["分かっていないこと"],
        "check": "どう確かめたか"
      }]
    }
  }
}
```

`inputs` から後は省けます（空とみなします）。

### 2.1 状態

| `state` | 意味 |
|---|---|
| `Verified` | 実物や現場で確かめた。または本人が決めた |
| `Valid` | 記録や中身と照らした。実際に使って確かめてはいない |
| `Hypothesis` | 下書き。まだ人が確かめていない |
| `Unknown` | 分からない所が残っていて、使えない |

- **`Stale`（古い）は書きません。** `inputs` の版が、いまの版と違うときに、道具が計算します。影響は下流へ順に伝わります。
- AIか道具が作った物を `Verified` にできるのは、人が実物で確かめたとき（`verdict`）だけです。
- 人の判断は `verdict: { "verdict": "proved" | "read" | "wrong", "why", "at", "by" }` に入ります。`by.kind` は `human` だけです。`wrong` のときは `rejected: true` が付きます。

### 2.2 中身（content）

`view` が見せ方です。成果ごとの書き方の見本は [src/board/shapes.json](../src/board/shapes.json) にあり、AIへの依頼文にも同じ物が入ります。

| `view` | 使う成果 |
|---|---|
| `brief` `facts` `roles` `states` `rules` `target` `compare` `authority` | 依頼、事実、関わる人、業務と状態、判断の規則、目的、減らす仕事、任せ方 |
| `experience` `objects` `ia` `flow` `content` `tokens` `issues` | 体験、扱う対象、構造と入口、流れ、載せる中身、見た目の決まり、点検 |
| `gallery` | 画面の画像の並び。`images[].asset` は `assets/` の中のファイル名 |
| `decisions` | 決めたこと。`choices` に画面案の判断、`ledger` に決めたことの扱い |
| `live` | `screen.js` の触れる画面。`show` は `base`（いまの画面）か `result`（決まった形） |
| `html` | `file` に `assets/` のHTML。`sandbox` を付けた枠の中で動く |
| `markdown` `json` `link` `image` | どの成果にも使える |

`roles` の1人ずつに、省略可の `id`（例 `R-1`）を書けます。英字で始まる、英数字とハイフンの40文字までで、同じ版の中で重ねられません。
名前を直しても同じ人なら、次の版でも同じ `id` を使います。別の人に使い回しません。案件の外（埋め込み先や、ほかの案件）から人を指すときの番号です。
案件の中の `stories[].role` などは、これまでどおり名前で書きます。

`experience`、`objects`、`flow` がそろうと網羅の検査が、`mock` があると見せる前の検査が動きます。見つけた抜けは、その成果物の場所と一緒に「見落とし」に出ます。抜けは `check` のエラーにはなりません。
UX Stack の検査に渡す照合表は、成果物の中身から道具が作ります。二重に書く必要はありません。

### 2.3 人への問い（asks）

AIには分からないことを、1つずつ短く人に聞く所です。MCPの `ask_human` か、画面で答えたときに書かれます。

```jsonc
"authority": [{
  "id": "q1",                      // 英小文字と数字。同じ項目の中で重ねない
  "text": "予約の取りやめを、お客さんが自分でしてよいですか",   // 120文字まで
  "why": "決まりが見つからなかった", // 省略可。160文字まで
  "choices": ["よい", "店に連絡してもらう"],   // 省略可。40文字までを2〜6個
  "by": { "kind": "ai", "name": "AI（下書き）" }, "at": "2026-12-18",
  "answer": { "text": "よい", "by": { "kind": "human", "name": "店主" }, "at": "2026-12-19", "v": 1 }   // 答えるまで無い
}]
```

- `answer.by.kind` は `human` だけです。`answer.v` は、答えたときの成果物の版（まだ無ければ 0）です。それより新しい版ができるまで、AIの番として「答えを中身に入れる」が出ます。
- 答えの無い問いがある項目は、人の番になります。
- 依頼、事実、いまの画面などは、まだ何も無いとき、決まった問い（`roadmap.ja.json` の `ask`）が出ます。答えると、ここに書かれます。

### 2.4 まず1周（first-lap）

`routes` が `["first-lap"]` だけの案件は、4つの画面（渡す、答える、選ぶ、1枚）で開きます。UX Stack の経路ではなく、この道具が `roadmap.ja.json` の `playbooks` で足した物です。

- 依頼（`brief`）の `content.material` に、渡した材料が入ります。`url`、`image`（`assets/` のファイル名）、`doc`（案件フォルダの `material.md`）のどれかです。材料が無いと選んだときは `none: true` です。
- 決めたこと（`decisions`）の `content.lap` に、`missed`（見落とし）、`options`（案ごとの `idea`、`gain`、`lose`、`needs`）、`breaks`（人の答えが入ったとき、問いと答えごとに、前提が崩れる案とその理由）、`about`（問いごとに、聞いた推測の番号。答えても確認済みにはしない）、`checks`（次に確かめること）が入ります。
- 問いは `asks.target` に、案は `board.json` の問い `way` に入ります。`screen.js` は道具が作ります。
- 1枚はどこにも保存しません。`kind` が `guess` の事実、答えの無い問い、確かめていない目的は、いつも「まだ仮説のこと」に出ます。
- 1周の後に深めると、`routes` に `redesign` が足されます。

## 3. board.json（画面案）

画面の案を触って選ぶ工程です。形は 0.1 の `case.json`（`uxw.case/1`）と同じで、選んだ結果は成果物「決めたこと」（`decisions`）の `choices` に入ります。
`board.json` の `id` と `version` は、画面案だけのものです。

知らない項目は `check` がエラーにします（書き間違いを見つけるため）。
文字列はすべてただの文字として描かれます。HTMLは効きません。`\n` は、仕事の流れの箱の中でだけ改行になります。

```jsonc
{
  "schema": "uxw.case/1",
  "id": "bike-shop",              // 保存の単位。英小文字・数字・ハイフン
  "version": "1",                 // 文字列。事実、問い、案を変えたら上げる
  "title": "予約の変更",           // 上のバーと書き出しに出る

  "labels": {                     // 省略可
    "confirmed": "記録で確認",     // 確認済みの事実の見出し（既定「確認できた事実」）
    "hypothesis": "まだ仮説"
  },

  "frames": {                     // 画面の枠。名前は自由
    "phone": { "width": 360, "height": 640, "radius": 34 },
    "pc":    { "width": 1000, "height": 640, "radius": 12 }
  },

  "facts": [{
    "id": "calls",
    "short": "変更の電話が多い",    // 引いて見たときの短い文
    "text": "変更の電話が週23件。",
    "source": "電話の記録2週間分",  // 必須。出どころのない事実は書けない
    "status": "confirmed"          // "confirmed" か "hypothesis"
  }],

  "scope": [{
    "id": "undo",
    "who": "お客さん",
    "short": "間違いを戻す",
    "text": "押し間違えたら、元の予約に戻す",
    "in": true                     // AIの案。true=今回、false=あとで
  }],

  "questions": [ /* 3.1 */ ],
  "base":   { "title": "いまの画面", "line": "…", "frame": "phone" },
  "result": {
    "title": "決まった形",
    "screens": [{ "id": "pick", "line": "日時を選ぶとき", "frame": "phone" }]
  },
  "rules": [ /* 3.3 */ ]
}
```

| 項目 | 数 |
|---|---|
| facts / scope | それぞれ1〜8 |
| questions | 1〜9。うち下流が1つ以上。上流は0でもよい |
| options | 問いごとに2〜8 |
| result.screens | 1〜4 |

`id` はどれも `^[a-z][a-z0-9-]{0,39}$`。問いの `id` に
`all` `up` `down` `fact` `scope` `base` `res` は使えません。

### 3.1 問いと案

並び順がそのまま番号です。上流（仕事の形を決める問い）を先に、下流（画面を決める問い）を後に書きます。

```jsonc
{
  "id": "who",
  "stage": "up",                   // "up"=上流のカード、"down"=操作できる画面
  "nav": "任せ方",                  // 上のバーに出る短い名前
  "title": "変更の仕事を誰に任せるか",
  "skip": {                        // 省略可。条件が成り立つ間、この問いは決めなくてよい
    "when": { "scope": { "undo": false } },
    "text": "今回は作らない"
  },
  "options": [{
    "id": "mix",
    "name": "例外だけ店",
    "line": "何が良くなり、何を失うか。",
    "recommended": true,           // AIの推薦。問いごとに多くて1つ
    "needs": ["pass"],             // 頼っている事実の id。省略可
    "note": "…"                    // 省略可。下流の案の下に出る、操作の数など
  }]
}
```

上流の問いは、次のどちらかを持ちます。

**仕事の流れ `flow`** — 道具が描きます。

```jsonc
"flow": {
  "lanes": [                       // 2〜4列
    { "label": "お客さん", "style": "outline" },
    { "label": "仕組み",   "style": "muted" },
    { "label": "お店",     "style": "solid" }     // 目立たせたい負担
  ],
  "goneLabel": "店からなくなる仕事"
},
"current": {                       // 省略可。「いま」のカード
  "line": "電話1件ごとに、店の手が3回止まる。",
  "note": "黒い箱が、店の手が止まるところ",
  "steps": [{ "lane": 0, "text": "電話する" }]
},
"options": [{ "id": "auto", "…": "…",
  "steps": [{ "lane": 0, "text": "日時を選ぶ" },
            { "lane": 2, "text": "合わないとき\nだけ相談", "rare": true }],
  "gone": ["電話に出る"] }]
```

**自由なカード `card`** — `{ "height": 330 }`。中身は `screen.js` の `card()` が描きます。`current` は `{ "line": "…" }` だけです。

下流の問いは `"frame": "phone"` のように枠の名前を持ちます。画面は `screen.js` の `render()` が描きます。

### 3.2 条件

`skip.when` と `rules[].when` で同じ書き方をします。書いた項目がすべて成り立つとき真です。

| 書き方 | 意味 |
|---|---|
| `{ "pick": { "who": "ok" } }` | その案に決めている |
| `{ "pick": { "who": ["ok", "mix"] } }` | どれかに決めている |
| `{ "pick": { "who": null } }` | まだ決めていない |
| `{ "scope": { "reply": false } }` | 範囲に入っていない |
| `{ "fact": { "pass": "wrong" } }` | `right` 合っている / `wrong` 違う / `open` 人の判断なし |
| `{ "any": [ … ] }` `{ "all": [ … ] }` `{ "not": … }` | 組み合わせ |

### 3.3 確認の規則

```jsonc
{ "when": { "pick": { "who": ["ok", "mix"] }, "scope": { "reply": false } },
  "text": "「{who}」には店が返事をする画面が要るが、今回の範囲に入っていない。" }
```

`{who}` は、その問いで決めた案の名前に置き換わります。
案の `needs` が仮説のまま、または「違う」とされたときの確認は、道具が自動で出すので書きません。

## 4. screen.js

普通のスクリプトとして読み込まれます（`import` / `export` は使えません）。`defineScreen` を1回呼びます。

```js
UXWorkbench.defineScreen({
  // 画面ごとの最初の状態。画面は「いま」、下流の案ごと、決まった形ごとに1つずつある
  state(view) { return { slot: null }; },

  // 画面のHTML。値を入れるときは UXWorkbench.esc() を通す
  render(view) { return `<button data-act="go" data-key="go">変更する</button>`; },

  // 操作。状態を書き換えると描き直される。false を返すと描き直さない
  act(view, event) { if (event.act === "go") view.state.step = "done"; },

  // 省略可。人の判断が変わった後、描き直す前に呼ばれる
  update(view) {},

  // 省略可。画面の下に出す短い事実。描いた画面 view.el から測ってよい。
  // 省略すると、案の note が出る
  note(view) { return `押すのは${view.state.n}回`; },

  // "card" の問いがあるときだけ必須。上流のカードのHTML
  card(card) { return `<p>${UXWorkbench.esc(card.option)}</p>`; }
});
```

**view**

| 項目 | 中身 |
|---|---|
| `kind` | `"base"` いまの画面 / `"option"` 案 / `"result"` 決まった形 |
| `question` `option` | 案のとき、その問いと案の id。ほかは `null` |
| `screen` | 決まった形のとき、`result.screens` の id。ほかは `null` |
| `frame` | 枠の名前 |
| `state` | `state()` が返したもの。`act()` で書き換える |
| `el` | 画面の要素 |
| `pick(問い)` | いま効いている案の id か `null`。案の画面では、その問いだけ自分の案を返す。`base` では常に `null` |
| `inScope(id)` | 今回の範囲に入っているか |
| `fact(id)` | `true` 合っている / `false` 違う / `null` 判断なし |

**card** は `question`、`option`（「いま」のカードは `null`）、`pick`、`inScope`、`fact` を持ちます。

**HTMLの約束**

| 属性 | 意味 |
|---|---|
| `data-act="名前"` | 操作。ボタンは押したとき、`select`・チェック・ラジオは変えたとき、そのほかの入力欄は打つたびに（日本語の変換中は、確定したときに）`act()` が呼ばれる |
| `data-value="値"` | ボタンの `event.value` になる（文字列）。入力欄では、欄の値が `event.value` |
| `data-key="鍵"` | 描き直した後も同じ部品にフォーカスを戻す。画面の中で重ねない |
| `data-scroll` | 中をスクロールできる場所 |

`event` は `{ act, value, el }`。

**screen.css** のセレクタは `.screen`（画面）か `.card`（上流のカード）から始めます。枠の名前は `.screen[data-frame="pc"]` で選べます。
道具のクラスは `uxw-` で始まります。画像は `data:` で埋め込みます。

## 5. 判断（decisions）

画面案で人が決めたことだけが入ります。0.1 の形の案件では、これがそのまま保存、書き出し、埋め込みの形です。
いまの形では、`pick` から `scope` までが「決めたこと」の `content.choices` に入ります。

```jsonc
{
  "schema": "uxw.decisions/1",
  "caseId": "bike-shop",
  "caseVersion": "1",
  "pick":  { "who": "mix" },               // 問い → 案
  "no":    { "who.auto": true },           // 外した案。鍵は「問い.案」
  "memo":  { "who.mix": "…" },             // 案へのメモ。鍵は「問い.案」
  "ask":   { "pick": "…" },                // 別の案の依頼。鍵は問い
  "why":   { "who": "…" },                 // 省略可。選んだ理由。鍵は問い。200文字まで
  "fact":  { "pass": true },               // true 合っている / false 違う
  "scope": { "reply": true }               // true 今回 / false あとで
}
```

判断のないものは鍵ごと入りません。JSONで256KBまで。
案件の版が変わって、なくなった案などへの判断は、読み込むときに外し、その件数を画面に出します。

`why` だけは省けます。無い判断もそのまま開け、書かれるまで書き出しにも入りません。案を選び直すと、前の理由は消えます（前の版があれば、そこに残ります）。
`why` を知らない前の版の道具は、`why` のある判断を断ります。埋め込み先は、道具を新しくしてから理由を保存してください。

## 6. 変更（work）

画面で入れた変更です。組み立てた案件からの違いだけを持ち、保存、書き出し、埋め込みで同じ形です。

```jsonc
{
  "schema": "uxw.work/1",
  "caseId": "bike-shop",
  "caseVersion": "2",
  "routes": ["redesign"],                    // 経路を変えたときだけ
  "artifacts": { "states": { "versions": [ /* 2 と同じ */ ] } },   // 変えた成果物だけ。版は全部
  "from": { "states": "1a2b3c4d" },          // 変える前の中身の印。中は解釈しない
  "memo": { "states": "…" },
  "asks": { "…": [] },                       // 問いか答えを変えたときだけ。全部
  "removed": ["cause"]                       // もとの案件にあった成果物を消したときだけ
}
```

- JSONで2MBまで。
- 案件の側が新しくなっていたら、その成果物は案件の物を使います。外した変更は画面に知らせ、写せます。
- `serve` と `mcp` で開いた画面では、変更はすぐ案件フォルダに入ります。`build` したHTMLで入った変更は、書き出して `npx @unson/ux-workbench import 変更.json my-case` で戻せます。
- 0.1 の判断（`uxw.decisions/1`）も、同じ `id` の案件で読み込めます。

## 7. AIへの依頼と、戻り（result）

「AIに渡す」は、使う能力の手順、入力の版、足りない物、完了条件、返し方を1つの文にします。戻りは次の形です。Markdown だけでも受け取れます。

```jsonc
{ "schema": "uxw.result/1", "artifact": "context", "content": { "view": "roles", "…": "…" },
  "basis": ["…"], "inputs": { "evidence": 1 }, "overturn": ["…"], "open": ["…"] }
```

AIが `state` を書いてきても使いません。戻りは必ず `Hypothesis` で入ります。

### 7.1 MCP

`npx -y @unson/ux-workbench mcp <dir>` は、標準入出力で話すMCPの口です。約束の版は 2026-07-28 と、`initialize` から始める 2025-11-25、2025-06-18、2025-03-26、2024-11-05 に答えます。使うのは道具（tools）だけなので、SDKは入れず、実行時の依存は0のままです。

| 道具 | すること |
|---|---|
| `read_status` | 段階、次の番、AIができること、人を待っていること、新しい答え、見落とし |
| `read_artifact` | 1つの項目の手順、もとにする中身と版、人の答えと判断、いまの中身、`content` の形、`base_version` |
| `put_artifact` | 新しい版を入れる。必ず `Hypothesis`、`by.kind` は `ai` |
| `ask_human` | 人への短い問いを置く（1回に3つ、答え待ちは1項目に5つまで） |
| `draft_first_lap` | 「まず1周」の下書きをまとめて入れる。案件がまだ無ければ `start`（困りごとと材料）から作る。だめな所があれば何も書かずに全部返し、次からは直した所だけを受け取る |
| `open_screen` | 画面を開くURLを返す。初めて呼ばれたときに、127.0.0.1 で `serve` と同じ物を始める |

- 書く前に、`check` と同じ検査を通します。`base_version` か、`inputs` に書いた版が、いまの版と違えば、何も書かずに断ります。
- `state`、`verdict`、画面案の `choices`（`why` を含む）、`ledger` の `approval`、問いの `answer` は書けません。いまある決定は、AIの版にそのまま引き継がれます。
- 返り値の先頭に、人へ伝える短い案内（`tell_now`）が付くことがあります。段階の名前、番号、いまの場所は、画面と同じ元から作ります。つないで最初は道のりの全体、その後は段階の始めと終わりだけです。途中からの最初の `read_status` は、案内だけを返します。
- `draft_first_lap` で人が選んだ後と、人が判断した項目があるときは、断ります。
- 画像とHTMLは、AIが自分で `assets/` に置き、`content` にはファイル名を書きます。

### 7.2 つなぎ方を手で書くとき

画面に出る1行と同じ物です。`my-case` の場所は、`/` から始まる形で書きます。

```bash
claude mcp add ux-workbench -- npx -y @unson/ux-workbench mcp "$PWD/my-case"
```

```json
{ "mcpServers": { "ux-workbench": { "command": "npx", "args": ["-y", "@unson/ux-workbench", "mcp", "/…/my-case"] } } }
```

## 8. 公開API

### ブラウザ（組み立て済みHTMLの中）

| 名前 | 中身 |
|---|---|
| `UXWorkbench.defineScreen(screen)` | 画面を登録する。1回だけ |
| `UXWorkbench.esc(文字列)` | HTMLとして安全な文字にする |
| `UXWorkbench.version` | 道具の版 |

これ以外は内部です。起動は組み立て済みHTMLが自分で行います。
単体で開くとブラウザ内に、`iframe` の中では埋め込み先に保存します。

### Node

```js
import { checkCase, buildCase, validateWork, validateDecisions } from "@unson/ux-workbench";

const { errors, warnings, case: data, gaps, next } = await checkCase("my-case");
const { html, case: built } = await buildCase("my-case");   // 検査に落ちると例外
const work = validateWork(value, { caseId: "bike-shop" });  // { ok, errors }
const old = validateDecisions(value, { caseId: "bike-shop", caseData: data });   // 0.1 の形の案件
```

`validateWork` と `validateDecisions` は、埋め込み先が受け取った物を、形、大きさ、案件IDで検査するためのものです。
`gaps` と `next` は、いまの形の案件だけにあります。

### CLI

```text
npx @unson/ux-workbench [start] [--port 4173] [--no-open]   入口の画面を開く
npx @unson/ux-workbench init <dir> [--title 名前 [--route 経路]…]   --title があれば空の案件、無ければひな形
npx @unson/ux-workbench mcp <dir>                      AIをつなぐ（MCP、標準入出力）
npx @unson/ux-workbench check <dir>
npx @unson/ux-workbench build <dir> -o out.html
npx @unson/ux-workbench serve <dir> [--port 4173]      127.0.0.1 だけで待つ。変更は案件に残る
npx @unson/ux-workbench import <変更.json> <dir>       画面で書き出した変更を、案件に入れる
npx @unson/ux-workbench skills <dir>                   UX Stack と手引きのスキルを写す。上書きしない
npx @unson/ux-workbench upgrade <旧> <新> [--decisions 判断.json]
```

終了コードは、成功 0、検査や組み立ての失敗 1、使い方の誤り 2。

## 9. 0.1 の形の案件（uxw.case/1）

`case.json` の `schema` が `uxw.case/1` の案件は、0.1 と同じ画面で、同じ `uxw.decisions/1` を保存します。何も直さずに `check` `build` `serve` が使えます。

`npx @unson/ux-workbench upgrade 旧 新` は、書いてあることだけを移します。事実、いまの画面、決めたことの3つが、どれも仮説（`Hypothesis`）として入ります。ほかの成果物は作りません。元のフォルダは変えません。
