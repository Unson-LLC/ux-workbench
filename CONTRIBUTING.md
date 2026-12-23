# 開発に加わる / Contributing

Issue と Pull Request は、日本語でも英語でもかまいません。 Issues and pull requests are welcome in Japanese or English.

## 準備

```bash
npm ci
npx playwright install chromium
npm test                 # 単体テスト（Python 3 が要る）と、実ブラウザのテスト
npm run check:examples   # 見本とひな形の検査
npm run check:package    # 配布物の一覧が、控えと同じか
npm run check:private    # 公開してはいけないものの混入検査
```

## 守っていること

- **道具（`src/board` と `src/engine`）は題材を知らない。** 見本に合わせた分岐を入れません。必要な違いは案件の側で表します。
- **UX Stack の正本は `skills/ux-*` の1つだけ。** 能力の名前や数を、画面のコードに書きません。直し方は [docs/ux-stack.md](docs/ux-stack.md) にあります。
- **0.1 の案件と埋め込みを壊さない。** `uxw.case/1` は同じ画面、同じ保存の形で動かし続けます。
- **段階と項目の説明はデータに書く。** 段階の分け方、「何のため」、要る情報は `src/board/roadmap.ja.json`、見本は `samples.ja.json` です。段階の順は、UX Stack の依存と矛盾しないことを試験で見ています。
- **AIの口（MCP）に、人の判断を書く道具を足さない。** 確かめる、決める、理由、答えは、画面からだけ入ります。
- **会話の案内（`guide.js`）に、段階の名前や説明を書かない。** 画面と同じ元から作ります。
- **配布物のファイルを増減したら、`node scripts/check-package.js --write` で控えを直す。**
- **実行時の依存は0。** 開発用の依存も、理由がなければ増やしません。
- **`case.json` の文字列は、必ず `esc()` を通して描く。**
- **外部と通信しない。** 組み立てたHTMLのCSPを緩めません。
- **形を変えるときは、先に [docs/case-format.md](docs/case-format.md) か [docs/embedding.md](docs/embedding.md) を直す。** 埋め込み先がこの2つを頼りにしています。
- 見た目を変えるPull Requestには、前後の画像を1440pxと390pxで付けます。見本と README の画像は `npm run images` で撮り直せます。

`src/board` と `src/engine` のモジュールは、組み立てるときに1つのスクリプトへつなぎます。`import` は1行で書き、`export` は宣言の前に付け、最も外側の名前は重ねないでください。

## 実際の案件を持ち込まない

見本、テスト、Issue、画像には、架空のものだけを使います。社内の画面、顧客や同僚の名前、課題番号、鍵は入れないでください。

混入検査に自分の組織の語を加えるときは、追跡されない `.private-terms` に1行1語で書きます。CIでは、同じ内容を `UXW_PRIVATE_TERMS` という secret に置けます。
