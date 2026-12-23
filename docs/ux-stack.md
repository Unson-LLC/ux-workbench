# 同梱している UX Stack

UX Stack は、UXの仕事を19の能力に分け、どれが、何をもとに、何を作るかを決めた手順です。`skills/ux-*` に入っています。

- **AIのスキルとして**: 入口は `skills/ux-mode/SKILL.md`。`npx @unson/ux-workbench skills <スキル置き場>` で写せます。
- **画面の定義として**: 道のりの項目、つながりの並び、次の番、変更の影響、依頼文は、同じファイルから組み立てます。別の写しは持ちません。

| ファイル | 中身 |
|---|---|
| `skills/ux-<能力>/SKILL.md`（19） | 能力ごとの手順 |
| `skills/ux-mode/SKILL.md` | 共通の入口 |
| `skills/ux-mode/references/stack.json` | 能力、入力、成果、経路12 |
| `skills/ux-mode/references/principles.md` | 判断原則 |
| `skills/ux-mode/references/guide.md` | 経路の選び方と、検査の使い方 |
| `skills/ux-mode/scripts/plan.py` | 次に進められる能力を出す |
| `skills/ux-mode/scripts/coverage_check.py` | 体験、扱う対象、流れの抜けを見る |
| `skills/ux-mode/scripts/show_check.py` | 人に見せる前に、決めたことと中身の抜けを見る |
| `skills/ux-mode/scripts/check.py` | 上の3つの自己検査 |
| `skills/ux-mode/examples/` | 入力の見本 |

検査は Python 3 の標準ライブラリだけで動きます。盤面は同じ計算を JavaScript で行い、`test/unit/parity.test.js` が両方の答えを比べます。

## 元の版から取り込み直す

`skills/ux-*`（`ux-workbench` を除く）は、別の場所で育てている元の版から作っています。**直接は直しません。**

```bash
node scripts/stack/import.js <元の skills フォルダ> <版の印>
npm run check:private && npm run test:unit
UX_STACK_DIR=<元の skills フォルダ>/ux-mode node --test test/unit/parity.test.js   # 元の Python とも比べる
```

元の版との違いは `scripts/stack/rules.json` にだけ書きます。

- 元の行をハッシュで指し、置き換えた後の文と、直す理由を持ちます。元の文は持ちません。
- 元の行が変わって決まりが当たらなくなると、何も書き換えずに止まり、見直す場所を出します。
- 元の版に**新しく足された行**は、そのまま入ります。`check:private` を通した上で、`git diff` を人が読んでください。

直す理由は6つです。個人名、内輪の言い方、特定のサービスの名前、外部のスキルが前提の手順、社内の道具や工程、社内の出来事に由来する例。能力、依存、経路、検査の計算は変えません。
