# UX Workbench

[English](README.en.md)

UXの仕事の工程と成果物を、1枚の盤面で見て進めるための道具です。UXの手順「UX Stack」を同梱しています。

![自転車店の予約の変更を進めている盤面。依頼と事実から、判断、体験、流れ、画面案、画面まで、成果物が線でつながって並ぶ](docs/images/board.png)

- **いまどこで、次に誰が何をするかが分かる。** 人の番とAIの番を分けて出します。
- **成果物を、実物の形で見る。** 状態は図、体験は地図、画面は触れる画面として開きます。もとにした物、版、覆る条件も分かります。
- **変える前に、影響が見える。** 上流を直すと、どの成果物が古くなるかを先に出します。
- **AIに次の仕事を渡す。** 手順、入力、足りない物を入れた依頼文を作り、戻った物を仮説として取り込みます。確かめるのは人です。
- **見落としに気づける。** 流れに入っていない話、決める人のいない項目、確かめずにやめたことを、場所と一緒に出します。

![「扱う対象」を開いた画面。だれが何をできるかの表と、決める人が空欄の項目、右に状態と根拠が並ぶ](docs/images/artifact.png)

## 5分で見本を開く

要るのは Node.js 20 以上だけです。インストールする依存はありません。

```bash
git clone https://github.com/Unson-LLC/ux-workbench.git
cd ux-workbench
node bin/ux-workbench.js serve examples/bike-shop
```

<http://127.0.0.1:4173/> を開き、次を試してください。

1. 上の「次はこれ」を押す。AIの下書きが開きます。「確かめた」か「違う」を選びます。
2. 盤面で「画面案と決定」を開き、「3 選び方」を押す。4つの案を触って比べます。

   ![新しい日時をどう選ぶか、の4つの案](docs/images/options.png)

3. 「事実」を開き、「盤面で見る」を押す。変えると古くなる成果物が分かります。

   ![事実を変えたときに古くなる成果物に、印が付いた盤面](docs/images/impact.png)

4. 「見落とし」を押す。1つ選ぶと、その場所が開きます。
5. 右上の「AIに渡す」を押す。次の仕事の依頼文が出ます。

見本の店、人、数字はすべて架空です。

## 自分の案件を作る

```bash
npx @unson/ux-workbench init my-case              # ひな形を置く
npx @unson/ux-workbench check my-case             # 形の誤りと、見落とし、次の番を出す
npx @unson/ux-workbench serve my-case             # 手元で開く。直したら読み直す
npx @unson/ux-workbench build my-case -o out.html # 1つのHTMLにまとめる
npx @unson/ux-workbench import 変更.json my-case   # 画面で入れた変更を、案件に戻す
```

**`npx ux-workbench` は別の作者のものです。必ず `@unson/` を付けてください。**

案件は、成果物の版を書く `case.json` と、画像などを置く `assets/` です。画面の案を触って選ぶときは、`board.json`、`screen.js`、`screen.css` を足します。書き方は [docs/case-format.md](docs/case-format.md) にあります。

## AIと使う

```bash
npx @unson/ux-workbench skills <エージェントのスキル置き場>
```

UX Stack の20個（入口の `ux-mode` と、能力19）と、案件の作り方の手引き `ux-workbench` を置きます。同じ名前のスキルがあれば、何も書かずに止まります。「〇〇のUXを ux-mode で進めて、UX Workbench で見せて」と頼めます。

UX Stack は、画面を使わなくても、AIのスキルとしてそのまま動きます。中身は [docs/ux-stack.md](docs/ux-stack.md) にあります。

## 0.1 から使っている人へ

0.1 の案件は、直さずにそのまま開けます。画面も保存の形も同じです（見本: `examples/library-desk`）。新しい盤面に移すときは、次を使います。元のフォルダは変わりません。

```bash
npx @unson/ux-workbench upgrade 旧フォルダ 新フォルダ --decisions 判断.json
```

`--decisions` は省けます。

## 操作

| したいこと | マウスと指 | キー |
|---|---|---|
| 盤面を動かす、拡大する | ドラッグ、スクロール、2本指 | |
| 全体を見る | 右上の「全体」 | `0` |
| 成果物を開く、閉じる | 押す、「← 盤面」 | `Enter`、`Esc` |
| 前後の成果物 | 右上の矢印 | `←` `→` |
| 元に戻す | 知らせの「元に戻す」 | `Ctrl` / `⌘` + `Z` |

スマホでは、盤面の代わりに、番の順の一覧が出ます。

## 保存と埋め込み

組み立てたHTMLは外部と通信しません。単体で開くと、変更はそのブラウザの中に残ります。

ほかのアプリの `iframe` で開くと、変更を埋め込み先に保存できます。やり取りの約束は [docs/embedding.md](docs/embedding.md) にあります。

## いまの制限

- 道具の表示は日本語だけです。
- AIを直接は呼びません。依頼文を写して渡し、戻った物を貼ります。
- 同時に編集する機能はありません。埋め込み先での保存は、版が食い違うと止まり、上書きしません。
- 検査は、書いた中身の抜けを見つけるだけです。書かれていない事実には気づけません。

## 開発

[CONTRIBUTING.md](CONTRIBUTING.md) ・ [SECURITY.md](SECURITY.md) ・ [CHANGELOG.md](CHANGELOG.md)

[MIT License](LICENSE) © Unson LLC
