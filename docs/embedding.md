# 埋め込み

組み立て済みHTMLを `iframe` で開き、変更を埋め込み先に保存する方法です。通信の約束は 0.1 から変わっていません。0.3 で足した物は、どれも省略できます。

## 開き方

```html
<iframe sandbox="allow-scripts" src="/…/case.html" title="UX Workbench"></iframe>
```

- `allow-same-origin` は付けません。案件の画面コードから、埋め込み先のCookie、トークン、DOMに触れられなくなります。
- `srcdoc` で開くと埋め込み先のCSPを引き継ぎ、中のスクリプトが止まることがあります。別の応答として `src` で開くのが確実です。その応答に `Content-Security-Policy: sandbox allow-scripts` を付けると、URLを直接開かれたときも隔離されます。直接開いたときは保存できないと表示します。

## 通信

1. 埋め込み先は、`src` を設定する前に `message` を待ち始めます。
2. iframe → 親: `{ type: "uxw.ready", protocol: 1 }`。1回だけ送ります。
3. 親は `event.source === iframe.contentWindow` を確かめ、`MessageChannel` の port を1つ付けて返します。
   `{ type: "uxw.init", protocol: 1, caseId, caseVersion, decisions, revision, readOnly, user: { label }, saveTimeoutMs?, hostStatus? }`
4. 以後は port だけを使います。

| 向き | 内容 |
|---|---|
| iframe → 親 | `{ type: "uxw.save", requestId, baseRevision, decisions }` |
| 親 → iframe | `{ type: "uxw.saved", requestId, revision }` |
| 親 → iframe | `{ type: "uxw.error", requestId, code, message }` |

- `decisions` は、保存した中身。まだなければ `null`。形は案件で決まります。通信の項目の名前は、0.1 から変えていません。

| 案件の `schema` | `decisions` の形 | 大きさ | 検査 |
|---|---|---|---|
| `uxw.case/1` | [`uxw.decisions/1`](case-format.md#5-判断decisions) | 256KBまで | `validateDecisions` |
| `uxw.case/2` | [`uxw.work/1`](case-format.md#6-変更work) | 2MBまで | `validateWork` |

- `uxw.case/2` の案件に、前に保存した `uxw.decisions/1` を渡してもかまいません。`caseId` が同じなら、画面案の判断として読み込みます。次の保存からは `uxw.work/1` です。
- `revision` は、渡した `decisions` の版。iframe は中身を解釈せず、次の `baseRevision` としてそのまま返します。まだなければ `null`。
- `saveTimeoutMs`（省略可、1000〜120000）は、iframe が保存の返事を待つ時間。省くと15秒です。埋め込み先が保存を打ち切る時間より長くすると、両方の表示が食い違いません。
- `hostStatus: true`（省略可）は、保存の状態を埋め込み先が表示するという印です。iframe は状態を重ねて出さず、失敗したときの操作（「もう一度保存」「結果をコピー」または「変更を写す」）だけを出します。
- `code` は `conflict`（ほかの人が先に保存した）、`forbidden`、`invalid`、`unavailable`。
- `caseId` か `caseVersion` が組み立て済みHTMLと違うとき、iframe は変更を受け付けません。
- 知らない `type` は、どちらの側も捨てます。

### 案件の側の変更を、開いたまま伝える（省略可、0.3 から）

保存先の案件そのものが変わる場所（手元の `serve` など）で使います。使わなければ、これまでと同じです。`uxw.case/2` の案件だけで動きます。

- `uxw.init` に `live: true` を付けます。`keeper`（例「案件フォルダ」）を付けると、保存先の名前として画面に出ます。
- 親 → iframe: `{ type: "uxw.case", case, revision, assets? }`。`case` は、組み立てたHTMLに入る案件と同じ形です。iframe は、まだ保存していない変更を載せ替えて描き直します。同じ成果物を両方が変えていたら、届いた方を残し、外した変更は写せるように出します。`assets` は、変わった画像（ファイル名 → data URL）です。
- 親 → iframe の `uxw.saved` に、保存した後の `case` を付けられます。次の `decisions` は、この `case` からの違いになります。`live` のときは、必ず付けてください。
- `live` のときに `conflict` を返す前には、いまの `uxw.case` を送ります。iframe は止まらず、載せ替えてから保存し直します。
- iframe → 親: `{ type: "uxw.place", hash }`。開いている場所です。枠を読み直すときに `src` の後ろへ付けると、同じ所が開きます。

- 親 → iframe: `{ type: "uxw.link", tools?, ask?, ai, home }`。AIのつなぎ方と、つながっているAIです。送らなければ、画面に出ません。
- iframe → 親: `{ type: "uxw.go", to: "home" | "file" }`。入口へ戻る、案件を1つのファイルで受け取る、の頼みです。扱えなければ捨ててかまいません。

## 保存の表示

- 「保存しました」と出すのは `uxw.saved` を受けた後だけです。
- 失敗しても入力は残り、「保存できていません」と出ます。`conflict` の後は自動でも手動でも上書きせず、開き直すまで保存を止めます。開き直すと手元の判断は消えるので、その表示から写せます。
- 待つ時間を過ぎると「保存できていません」と出ます。その後に返事が届けば、次の保存を送っていない限り、表示をその返事に合わせます。
- 保存は1件ずつ送ります。返事を待つ間の変更は、次の1回にまとめます。

## 埋め込み先の責任

- 受け取った内容を、形、大きさ、案件IDで検査してから保存する。Node なら上の表の関数が使えます。
- 保存は済んだのに返事だけが失われたとき、次の保存は古い `baseRevision` で届きます。保存先の中身がこの画面の送った内容と同じかを確かめ、自分の保存を `conflict` にしない。
- 認証、権限、組織の境界、監査。
- トークン、メールアドレス、内部IDを iframe に渡さない。
