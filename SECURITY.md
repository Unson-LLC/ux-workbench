# 安全について / Security

## 報告 / Reporting

弱点を見つけたら、公開の Issue ではなく、このリポジトリの Security タブの「Report a vulnerability」から知らせてください。

Please report vulnerabilities through “Report a vulnerability” in this repository's Security tab, not in a public issue.

直すのは最新の版だけです。 Only the latest version is supported.

## 何を守っているか

| 場面 | 守り方 |
|---|---|
| `case.json` の文字列 | HTMLとして解釈せず、文字として描く |
| 組み立てたHTML | CSPで外部の読み込みと通信を止め、中のスクリプトをハッシュで限る |
| 埋め込み | `sandbox="allow-scripts"` の別オリジンで動き、埋め込み先のCookie、保存領域、DOMに触れられない。相手の確認の後は、渡された port だけを使う |
| `serve` | 127.0.0.1 だけで待ち、ほかのホスト名の要求を断る |

## 守っていないこと

- **`screen.js` は案件のコードで、そのまま動きます。** 信頼できない案件は、単体で開かず、`sandbox` を付けた `iframe` の中で開いてください。`check` は動かなくなる書き方を知らせるもので、悪意のあるコードを見抜くものではありません。
- 判断は、ブラウザの中に暗号化せずに残ります。
- 認証、権限、監査は、埋め込み先の仕事です。受け取った判断は `validateDecisions` で検査してから保存してください。
