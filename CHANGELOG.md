# 変更履歴

書き方は [Keep a Changelog](https://keepachangelog.com/ja/1.1.0/)、版の付け方は [Semantic Versioning](https://semver.org/lang/ja/) に沿います。

## [未公開]

### 追加

- 埋め込み先が、保存の返事を待つ時間（`saveTimeoutMs`）と、保存の状態を自分で表示すること（`hostStatus`）を伝えられる

### 修正

- 返事を待ちきれなかった保存が後から済んでも、「保存できていません」と出たままになっていた
- 案件のコードから WebRTC で外部へ送れた

## [0.1.0] - 2026-12-22

### 追加

- 案を並べて選ぶ作業面。問いの数、上流と下流、案の数、画面の枠は案件で決まる
- CLI: `init` `check` `build` `serve`
- ブラウザ内の保存と、`iframe` の埋め込み先への保存
- 判断の書き出し（文章、JSON）
- 見本2つ（自転車店の予約、図書館の窓口）と、AI向けの手引き
