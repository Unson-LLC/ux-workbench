# 案件（case）の形と、道具（engine）の公開API

この文書が、案件を書く人（人とAI）と、組み立て済みHTMLを取り込む埋め込み先の、両方の正本です。
埋め込みの通信は [embedding.md](embedding.md) に分けています。

## 1. ファイル構成

```text
bin/ux-workbench.js        CLI の入口
src/engine/                ブラウザで動く道具本体。題材を一切知らない
  engine.js                作業面、カメラ、問い、判断、描画
  layout.js                案件から配置を計算する（DOMを使わない）
  model.js                 判断の検査、条件の評価、つながりの確認、書き出し（DOMを使わない）
  adapters.js              保存先（local / host）
  engine.css  shell.html
src/cli/                   init / check / build / serve
src/index.js               Node から使う公開API
templates/basic/           init のひな形
examples/<name>/           見本の案件
skills/ux-workbench/       AI向けの手引き
```

案件は1フォルダです。

```text
my-case/
  case.json                事実、範囲、問いと案、仕事の流れ、確認の規則、版
  screen.js                案の画面を描く関数と操作
  screen.css               案の画面の見た目
```

`ux-workbench build my-case -o out.html` が、道具と案件を1つのHTMLにまとめます。
出来たHTMLは外部と通信しません（CSPでも止めています）。

## 2. case.json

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

  "questions": [ /* 2.1 */ ],
  "base":   { "title": "いまの画面", "line": "…", "frame": "phone" },
  "result": {
    "title": "決まった形",
    "screens": [{ "id": "pick", "line": "日時を選ぶとき", "frame": "phone" }]
  },
  "rules": [ /* 2.3 */ ]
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

### 2.1 問いと案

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

### 2.2 条件

`skip.when` と `rules[].when` で同じ書き方をします。書いた項目がすべて成り立つとき真です。

| 書き方 | 意味 |
|---|---|
| `{ "pick": { "who": "ok" } }` | その案に決めている |
| `{ "pick": { "who": ["ok", "mix"] } }` | どれかに決めている |
| `{ "pick": { "who": null } }` | まだ決めていない |
| `{ "scope": { "reply": false } }` | 範囲に入っていない |
| `{ "fact": { "pass": "wrong" } }` | `right` 合っている / `wrong` 違う / `open` 人の判断なし |
| `{ "any": [ … ] }` `{ "all": [ … ] }` `{ "not": … }` | 組み合わせ |

### 2.3 確認の規則

```jsonc
{ "when": { "pick": { "who": ["ok", "mix"] }, "scope": { "reply": false } },
  "text": "「{who}」には店が返事をする画面が要るが、今回の範囲に入っていない。" }
```

`{who}` は、その問いで決めた案の名前に置き換わります。
案の `needs` が仮説のまま、または「違う」とされたときの確認は、道具が自動で出すので書きません。

## 3. screen.js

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

## 4. 判断（decisions）

人が決めたことだけが入ります。保存、書き出し、埋め込みで同じ形です。

```jsonc
{
  "schema": "uxw.decisions/1",
  "caseId": "bike-shop",
  "caseVersion": "1",
  "pick":  { "who": "mix" },               // 問い → 案
  "no":    { "who.auto": true },           // 外した案。鍵は「問い.案」
  "memo":  { "who.mix": "…" },             // 案へのメモ。鍵は「問い.案」
  "ask":   { "pick": "…" },                // 別の案の依頼。鍵は問い
  "fact":  { "pass": true },               // true 合っている / false 違う
  "scope": { "reply": true }               // true 今回 / false あとで
}
```

判断のないものは鍵ごと入りません。JSONで256KBまで。
案件の版が変わって、なくなった案などへの判断は、読み込むときに外し、その件数を画面に出します。

## 5. 公開API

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
import { checkCase, buildCase, validateDecisions } from "@unson/ux-workbench";

const { errors, warnings, case: data } = await checkCase("my-case");
const { html, case: built } = await buildCase("my-case");   // 検査に落ちると例外
const { ok, errors: why } = validateDecisions(value, { caseId: "bike-shop", caseData: data });
```

`validateDecisions` は、埋め込み先が受け取った判断を、形、大きさ、案件IDで検査するためのものです。`caseData` を渡すと、問いや案の id があるかも見ます。

### CLI

```text
ux-workbench init <dir>
ux-workbench check <dir>
ux-workbench build <dir> -o out.html
ux-workbench serve <dir> [--port 4173]      127.0.0.1 だけで待つ
```

終了コードは、成功 0、検査や組み立ての失敗 1、使い方の誤り 2。
