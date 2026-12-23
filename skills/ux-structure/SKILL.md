---
name: ux-structure
description: 入口と情報の優先度を決め、判断に必要な情報が同時に見えるか調べる。
disable-model-invocation: true
---

# ux-structure（情報設計・判断根拠の同時可視化）

対象と変更範囲を確認して単独実行できる。入力は objects experience。既存資料の該当箇所を優先する。
入口と情報の優先度を決め、判断に必要な情報が同時に見えるか調べる。
出力 ia に対象、根拠、使用した入力版、未確定点、結論を覆す条件を添える。不足は missing として返し、他のスキルを再帰的に起動しない。
発散・制約仕分けは `ux-mode/references/principles.md`「発散フェーズの適用規則」に従う。
