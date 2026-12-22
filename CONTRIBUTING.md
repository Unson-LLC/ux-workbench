# 開発に加わる / Contributing

Issue と Pull Request は、日本語でも英語でもかまいません。 Issues and pull requests are welcome in Japanese or English.

## 準備

```bash
npm ci
npx playwright install chromium
npm test                 # 単体テストと、実ブラウザのテスト
npm run check:examples   # 見本とひな形の検査
npm run check:private    # 公開してはいけないものの混入検査
```

## 守っていること

- **道具（`src/engine`）は題材を知らない。** 見本に合わせた分岐を入れません。必要な違いは `case.json` か `screen.js` で表します。
- **実行時の依存は0。** 開発用の依存も、理由がなければ増やしません。
- **`case.json` の文字列は、必ず `esc()` を通して描く。**
- **外部と通信しない。** 組み立てたHTMLのCSPを緩めません。
- **形を変えるときは、先に [docs/case-format.md](docs/case-format.md) か [docs/embedding.md](docs/embedding.md) を直す。** 埋め込み先がこの2つを頼りにしています。
- 見た目を変えるPull Requestには、前後の画像を1440pxと390pxで付けます。README の画像は `npm run images` で撮り直せます。

`src/engine` のモジュールは、組み立てるときに1つのスクリプトへつなぎます。`import` は1行で書き、`export` は宣言の前に付け、最も外側の名前は重ねないでください。

## 実際の案件を持ち込まない

見本、テスト、Issue、画像には、架空のものだけを使います。社内の画面、顧客や同僚の名前、課題番号、鍵は入れないでください。

混入検査に自分の組織の語を加えるときは、追跡されない `.private-terms` に1行1語で書きます。CIでは、同じ内容を `UXW_PRIVATE_TERMS` という secret に置けます。
