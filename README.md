# UX Workbench

[English](README.en.md)

UXの案を、操作できる画面として1つの作業面に並べ、人が選び、決めたことをAIに渡すための道具です。

![案を並べた作業面。左から、現場の事実、仕事の進め方の案、つくる範囲、いまの画面、画面の案、決まった形が並ぶ](docs/images/bike-shop-all.png)

- **上流から下流まで1枚で見る。** 現場の事実、仕事の進め方、つくる範囲、画面の案、決まった形がつながって見えます。
- **案は触れる。** どの案も、最後まで押して試せます。上で決めたことは、下の画面にすぐ反映されます。
- **食い違いに気づける。** 仮説のままの前提や、範囲に入れていないものに頼る決定を知らせます。
- **決めたことだけを渡す。** 文章かJSONで書き出し、次の作業をするAIに渡します。

案件を書くのは主にAIです。そのための手引きが [skills/ux-workbench/SKILL.md](skills/ux-workbench/SKILL.md) にあります。

## 5分で見本を開く

要るのは Node.js 20 以上だけです。インストールする依存はありません。

```bash
git clone https://github.com/Unson-LLC/ux-workbench.git
cd ux-workbench
node bin/ux-workbench.js serve examples/bike-shop
```

<http://127.0.0.1:4173/> を開き、次を試してください。

1. 上のバーの「3 選び方」を押す。4つの案が並びます。
2. 案の中のボタンを押して、予約を変えてみる。
3. 気に入った案の「これにする」を押す。
4. 「決まった形」を押す。選んだ案を組み合わせた画面が出ます。
5. 右上の「結果を渡す」で、決めたことを文章かJSONで受け取る。

![新しい日時をどう選ぶか、の4つの案](docs/images/bike-shop-options.png)

PCの画面の見本もあります: `node bin/ux-workbench.js serve examples/library-desk`

![図書館の窓口の画面を比べる、2つの案](docs/images/library-desk-options.png)

見本の店、館、数字はすべて架空です。

## 自分の案件を作る

```bash
npx @unson/ux-workbench init my-case              # ひな形を置く
npx @unson/ux-workbench check my-case             # 形、参照切れ、書き忘れを検査する
npx @unson/ux-workbench serve my-case             # 手元で開く。直したら読み直す
npx @unson/ux-workbench build my-case -o out.html # 1つのHTMLにまとめる
```

npm にはまだ公開していません。それまでは、このフォルダで `npx @unson/ux-workbench` を `node bin/ux-workbench.js` に読み替えてください。

案件は `case.json`（事実、範囲、問いと案、確認の規則）、`screen.js`（画面と操作）、`screen.css`（見た目）の3つです。書き方は [docs/case-format.md](docs/case-format.md) にあります。

AIに頼むなら、`skills/ux-workbench` をエージェントのスキルの置き場所に入れて、「〇〇の画面の案を UX Workbench で並べて」と伝えます。

## 操作

| したいこと | マウスと指 | キー |
|---|---|---|
| 動かす、拡大する | ドラッグ、ホイール、2本指 | |
| 全体 / 上流 / 下流 | 上のバー | `0` / `u` / `d` |
| 問いへ移る / 決まった形 | 上のバー | `1`〜`9` / `r` |
| 前の案、次の案 | スマホでは左下の矢印 | `←` `→` |
| これにする / 外す / メモ | 案の下のボタン | `a` / `x` / `m` |

## 保存と埋め込み

組み立てたHTMLは外部と通信しません。単体で開くと、判断はそのブラウザの中に残ります。

ほかのアプリの `iframe` で開くと、判断を埋め込み先に保存できます。やり取りの約束は [docs/embedding.md](docs/embedding.md) にあります。

## いまの制限

- 道具の表示は日本語だけです。
- 同時に決める機能はありません。埋め込み先での保存は、版が食い違うと止まり、上書きしません。

## 開発

[CONTRIBUTING.md](CONTRIBUTING.md) ・ [SECURITY.md](SECURITY.md) ・ [CHANGELOG.md](CHANGELOG.md)

[MIT License](LICENSE) © Unson LLC
