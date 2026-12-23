---
name: ux-render
description: 主要状態と例外を、決めたことと実際の量の中身を入れて操作可能にし、同じ課題を異なる手順で解く案を必要に応じて比較。
disable-model-invocation: true
---

# ux-render（主要状態・例外のインタラクティブモック制作）

対象と変更範囲を確認して単独実行できる。入力は flow tokens decisions content（計画が scope を示したときは scope と tokens）。既存資料の該当箇所を優先する。
主要状態と例外を操作可能にし、同じ課題を異なる手順で解く案を必要に応じて比較。
前に決めたことを全部入れ、実際の業務の種類・件数・画像で埋める。
作ったら（プランナーの `show_check` が空なら不要）、固定で書いた値を洗い出し、`fixed_values` に書く（対象と書き方は `ux-mode/references/guide.md`「項目と固定値」）。網羅の照合表があればその中に、無ければ `show_check.py` に渡す照合表に書く。
見せる前に（プランナーの `show_check` が空なら不要）、`ux-mode` の `scripts/show_check.py` を通す。`errors` があれば見せない。`tell_first` は見せる文の最初に書く。
出力 mock に対象、根拠、使用した入力版、未確定点、結論を覆す条件を添える。不足は missing として返し、他のスキルを再帰的に起動しない。
直すときは、変える1点と変えない範囲を先に書き、同じ大きさの前後の画像で比べる。
