---
name: ux-measure
description: 導入前後の比較条件と交絡要因を示し、他者への負担移転も確認する。
disable-model-invocation: true
---

# ux-measure（導入前後インパクト測定・負担移転確認）

対象と変更範囲を確認して単独実行できる。入力は target baseline outcome。既存資料の該当箇所を優先する。
導入前後の比較条件と交絡要因を示し、他者への負担移転も確認する。
出力 impact に対象、根拠、使用した入力版、未確定点、結論を覆す条件を添える。不足は missing として返し、他のスキルを再帰的に起動しない。
