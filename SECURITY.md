# 安全について / Security

## 報告 / Reporting

弱点を見つけたら、公開の Issue ではなく、このリポジトリの Security タブの「Report a vulnerability」から知らせてください。

Please report vulnerabilities through “Report a vulnerability” in this repository's Security tab, not in a public issue.

直すのは最新の版だけです。 Only the latest version is supported.

## 何を守っているか

| 場面 | 守り方 |
|---|---|
| `case.json` と `board.json` の文字列 | HTMLとして解釈せず、文字として描く |
| 組み立てたHTML | CSPで外部の読み込みと通信を止め、中のスクリプトをハッシュで限る |
| 画面から入れたHTML | `sandbox="allow-scripts"` の枠に入れ、CSPも引き継ぐ。組み立てのときに案件に入っていた物のほかは、スクリプトも動かない |
| 埋め込み | `sandbox="allow-scripts"` の別オリジンで動き、埋め込み先のCookie、保存領域、DOMに触れられない。相手の確認の後は、渡された port だけを使う |
| `serve` | 127.0.0.1 だけで待ち、ほかのホスト名の要求を断る（DNS rebinding） |
| `serve` の書き込み口 | 起動ごとに変わる合い言葉、送り元（`Origin`）、`Host`、`Content-Type` を全部確かめる。ほかのサイトの枠には入らない。書いた物は、形と版を検査してから置き換える |
| `serve` の中の案件の画面 | 通信できず、別オリジンの `sandbox` の枠の中で動く。合い言葉は渡さない |
| MCP | 標準入出力だけで話す。読み書きは案件フォルダの中だけで、外を指すつなぎ（symlink）は断る。URLや資料を自分で取りに行かない。人の確認、決定、理由、答えを書く道具は無い |

## 守っていないこと

- **外部へ出る経路のうち、CSPでは止まらないものがあります。**
  - WebRTC: 組み立てるときに、案件のコードより先に使えなくします。Chromium、Firefox、WebKitで、送信が出ないことを確かめています（2026年12月）。`webrtc 'block'` というCSPの指定は、この3つでは効きませんでした。
  - `<link rel="preconnect">` と `dns-prefetch`: 止めていません。WebKitでは実際に外部のホストへ接続しました。悪意のある案件は、接続先の名前に情報を載せて送り出せます。
  - 組み立て済みHTMLそのものを書き換えられた場合は、上の対策も外されます。配る側でハッシュを確かめてください。
- **`screen.js` は案件のコードで、そのまま動きます。** 信頼できない案件は、単体で開かず、`sandbox` を付けた `iframe` の中で開いてください。`check` は動かなくなる書き方を知らせるもので、悪意のあるコードを見抜くものではありません。
- **MCP は、AIの書き込みの決まりです。** 同じ端末で、ファイルを直接書けるAIや、`screen.js` の中のコードまでは止めません。人の判断の印を確かに残したいときは、案件を版管理に入れてください。
- 判断と、画面から入れた成果物は、ブラウザの中に暗号化せずに残ります。
- 認証、権限、監査は、埋め込み先の仕事です。受け取った物は `validateWork` か `validateDecisions` で検査してから保存してください。
