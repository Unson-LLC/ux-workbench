# UX Workbench

[English](README.en.md)

UXの仕事を、段階を追ってAIと進めるための道具です。AIが材料を集めて下書きを作り、人は画面で見て、答えて、選びます。UXの手順「UX Stack」を同梱しています。

![自転車店の予約の変更を進めている道のり。6つの段階が左から右へ並び、1つ目が済み、2つ目が「いまここ」。上に「次にやること」が1つ出る](docs/images/road.png)

## AIとつなぐ

要るのは Node.js 20 以上だけです。

```bash
npx @unson/ux-workbench init my-case --title "予約の変更"                          # 空の案件を置く
claude mcp add ux-workbench -- npx -y @unson/ux-workbench mcp "$PWD/my-case"          # Claude Code につなぐ
```

ほかのAIは、MCPの設定に次を足します。`my-case` の場所は、`/` から始まる形で書きます。

```json
{ "mcpServers": { "ux-workbench": { "command": "npx", "args": ["-y", "@unson/ux-workbench", "mcp", "/…/my-case"] } } }
```

あとは、3つの繰り返しです。

1. **AIに頼む。** 「この画面のURLと、この議事録から、UX Workbench の案件を進めて。画面も開いて」。材料を読むのは、つないだAIです。
2. **見る。** AIが返したURLを開きます。段階を押すと項目が、項目を押すと、何のためか、できあがり、要る情報、次の動きが出ます。AIが書き足すと、開いたまま変わります。
3. **答える。** 人にしか分からないことだけが、短い問いで出ます。答え、合っているかの判断、選んだ案は案件に残り、AIが次に読みます。「続けて」と頼めば進みます。

![「目的」を開いた所。左にできあがり、右に要る情報の一覧と、「合っている」「違う」のボタン](docs/images/item.png)

**AIが入れた物は、必ず「仮説」です。** 確かめる、決める、理由を書く、は人だけができます。書いている間に版が変わっていたら、上書きせずに断ります。

**`npx ux-workbench` は別の作者のものです。必ず `@unson/` を付けてください。**

## 見本を触る

```bash
git clone https://github.com/Unson-LLC/ux-workbench.git
cd ux-workbench
node bin/ux-workbench.js serve examples/bike-shop
```

<http://127.0.0.1:4173/> を開き、次を試してください。答えや決定は `examples/bike-shop/case.json` に書かれます。元に戻すときは `git checkout examples` です。

1. 「次にやること」の「開く」を押す。AIの下書きを見て、「合っている」か「違う」を選びます。
2. 「仕事を減らし、任せ方を決める」の「任せ方」を開く。AIからの問いに答えます。
3. 「画面を選ぶ」の「画面案と決定」を開き、「全部見る・直す」から「3 選び方」を押す。4つの案を触って比べます。

   ![新しい日時をどう選ぶか、の4つの案](docs/images/options.png)

4. 右上の「つながり」を押す。どの成果物が、何をもとにしているかの図です。「事実」を開いて「盤面で見る」を押すと、変えたときに古くなる物が分かります。

   ![事実を変えたときに古くなる成果物に、印が付いた図](docs/images/impact.png)

5. 「見落とし」を押す。流れに入っていない話や、決める人のいない項目が、場所と一緒に出ます。

見本の店、人、数字はすべて架空です。

## コマンド

```bash
npx @unson/ux-workbench init my-case --title 名前  # 空の案件を置く。--title を省くと、書き方の例が入ったひな形
npx @unson/ux-workbench mcp my-case               # AIをつなぐ（MCP、標準入出力）
npx @unson/ux-workbench serve my-case             # AIなしで開く。答えと変更は案件に残る
npx @unson/ux-workbench check my-case             # 形の誤りと、見落とし、次の番を出す
npx @unson/ux-workbench build my-case -o out.html # 1つのHTMLにまとめて、人に渡す
npx @unson/ux-workbench import 変更.json my-case   # 渡したHTMLで入った変更を、案件に戻す
npx @unson/ux-workbench skills スキル置き場         # UX Stack と手引きを、AIのスキルとして写す
```

案件は、成果物の版を書く `case.json` と、画像などを置く `assets/` です。画面の案を触って選ぶときは、`board.json`、`screen.js`、`screen.css` を足します。書き方は [docs/case-format.md](docs/case-format.md) にあります。

MCPを使えないAIには、画面の「AIに渡す」で依頼文を写して渡し、戻った物を貼れます。UX Stack は、画面を使わなくてもAIのスキルとして動きます。中身は [docs/ux-stack.md](docs/ux-stack.md) にあります。

## 0.1 から使っている人へ

0.1 の案件は、直さずにそのまま開けます。画面も保存の形も同じです（見本: `examples/library-desk`）。新しい盤面に移すときは、次を使います。元のフォルダは変わりません。

```bash
npx @unson/ux-workbench upgrade 旧フォルダ 新フォルダ --decisions 判断.json
```

`--decisions` は省けます。

## 操作

| したいこと | マウスと指 | キー |
|---|---|---|
| 段階と項目を開く、閉じる | 押す、もう一度押す | `Enter`、`Esc` |
| 「つながり」の図を動かす、拡大する | ドラッグ、スクロール、2本指 | |
| 図の全体を見る | 右上の「全体」 | `0` |
| 成果物を大きく開いたときの前後 | 右上の矢印 | `←` `→` |
| 元に戻す | 知らせの「元に戻す」 | `Ctrl` / `⌘` + `Z` |

スマホでは、道のりは上から下へ並び、「つながり」は番の順の一覧になります。

## 保存と埋め込み

`serve` と `mcp` で開いた画面の変更は、案件フォルダの `case.json` に残ります。`build` で組み立てたHTMLは外部と通信せず、単体で開くと、変更はそのブラウザの中に残ります。

ほかのアプリの `iframe` で開くと、変更を埋め込み先に保存できます。やり取りの約束は [docs/embedding.md](docs/embedding.md) にあります。

## いまの制限

- 道具の表示は日本語だけです。
- 道具がAIを呼ぶことはありません。つないだAIに、人が頼んで動かします。URLや資料を自分で取りに行くこともありません。
- 複数の人が別々の端末から同時に編集する機能はありません。同じ成果物を同時に変えたときは、先に入った方を残し、後の変更は写せるように出します。
- 検査は、書いた中身の抜けを見つけるだけです。書かれていない事実には気づけません。

## 開発

[CONTRIBUTING.md](CONTRIBUTING.md) ・ [SECURITY.md](SECURITY.md) ・ [CHANGELOG.md](CHANGELOG.md)

[MIT License](LICENSE) © Unson LLC
