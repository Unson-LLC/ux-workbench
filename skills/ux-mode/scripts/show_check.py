"""見せる前の検査。前に決めたこと・載せる中身・名前の照合表（JSON）と、固定で書いた値を読み、抜けがあれば 1 で終わる。"""
import json, pathlib, sys
from coverage_check import check_file, fixed_values_errors, rows, text

SOURCES = {
    'answers': '本人の答え・決定の記録',
    'requirements': '要件・受入条件',
    'field': '現場の記録・実物',
    'previous': '前の版・前の試作',
}
STATUS = ('kept', 'later', 'dropped')


def number(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def show_check(ledger, base='.'):
    # base: coverage（網羅の照合表の場所）を読むときの起点。コマンドでは、この照合表があるフォルダ
    errors, tell = [], []
    if not isinstance(ledger, dict):
        return dict(ok=False, errors=['照合表の形が違う（JSON のオブジェクトにする）'], tell_first=[])
    sources = rows(ledger.get('sources'))
    found = []
    for kind, label in SOURCES.items():
        same = [s for s in sources if s.get('kind') == kind]
        if not same or not all(text(s.get('ref')) or text(s.get('none_reason')) for s in same):
            errors.append(f'{label}（{kind}）: 読んだ場所か、無いと言える理由がない')
        for s in same:
            ids = s.get('ids', None if text(s.get('ref')) else [])
            if ids and not text(s.get('ref')):
                errors.append(f'{label}（{kind}）: 決定の番号があるのに、読んだ場所（ref）がない')
            if isinstance(ids, list) and all(text(v) for v in ids):
                found += ids
            else:
                errors.append(f'{label}（{kind}）: 読んで拾った決定の番号（ids）がない。無かったなら空の一覧にする')

    decisions = rows(ledger.get('decisions'))
    if not decisions and not text(ledger.get('no_decisions_reason')):
        errors.append('決めたことが 1 件もない。無いなら no_decisions_reason に理由を書く')
    listed = [d.get('id') for d in decisions if text(d.get('id'))]
    if len(listed) != len(decisions) or len(set(listed)) != len(listed):
        errors.append('決定の番号（id）が、ないか重なっている')
    for v in sorted(set(found) - set(listed)):
        errors.append(f'拾った決定 {v} が、照合表の decisions にない')
    for v in sorted(set(listed) - set(found)):
        errors.append(f'決定 {v} が、どの出どころの ids にもない')
    for i, d in enumerate(decisions, start=1):
        name = d.get('text') if text(d.get('text')) else f'決定 {i}'
        if not text(d.get('text')) or not text(d.get('source')):
            errors.append(f'{name}: 内容か出どころがない')
        status = d.get('status')
        if status not in STATUS:
            errors.append(f'{name}: 扱い（kept / later / dropped）が決まっていない')
        elif status == 'kept':
            if not text(d.get('where')):
                errors.append(f'{name}: どの画面・操作に入れたか（where）がない')
        else:
            if not text(d.get('reason')):
                errors.append(f'{name}: 入れない理由（reason）がない')
            if status == 'later' and not text(d.get('tried')):
                errors.append(f'{name}: 今できないと確かめた方法（tried）がない')
            if status == 'dropped' and not text(d.get('approval')):
                errors.append(f'{name}: やめると決めた本人の答え（approval）がない')
            tell.append(f'{"後回し" if status == "later" else "やめた"}: {name}（{d.get("reason", "理由なし")}）')

    content = rows(ledger.get('content'))
    if not content:
        errors.append('載せる中身の表（content）がない')
    for i, c in enumerate(content, start=1):
        name = c.get('kind') if text(c.get('kind')) else f'中身 {i}'
        real, shown, media = c.get('real'), c.get('shown'), c.get('with_media')
        if not text(c.get('kind')) or not text(c.get('basis')):
            errors.append(f'{name}: 種類か、実際の量の根拠（basis）がない')
        if not all(number(v) for v in (real, shown, media)):
            errors.append(f'{name}: 実際の量・載せた量・画像つきの量（real / shown / with_media）は 0 以上の整数で書く')
            continue
        if media > shown:
            errors.append(f'{name}: 画像つきの量が、載せた量より多い')
        for short, label, key in ((shown < real, f'実際 {real} 件のうち {shown} 件だけ', 'less_reason'),
                                  (media < shown, f'{shown} 件のうち画像は {media} 件', 'media_reason')):
            if short:
                if not text(c.get(key)):
                    errors.append(f'{name}: {label}。それで確かめられる理由（{key}）がない')
                tell.append(f'中身の不足: {name}は{label}（{c.get(key) or "理由なし"}）')

    name = ledger.get('name') if isinstance(ledger.get('name'), dict) else {}
    scope = name.get('scope') if isinstance(name.get('scope'), list) else []
    covers = name.get('covers') if isinstance(name.get('covers'), list) else []
    if not text(name.get('label')) or not scope or not all(text(s) for s in scope):
        errors.append('名前（name.label）か、扱う範囲（name.scope）がない（空文字不可）')
    outside = [s for s in scope if s not in covers]
    if outside:
        errors.append(f'名前「{name.get("label")}」から分からない範囲がある: {"・".join(map(str, outside))}')

    # 固定で書いた値。網羅の照合表があれば試作後の検査をここから必ず呼び、無ければ一覧をこの表で受け取る
    if ('coverage' in ledger) == ('coverage_none_reason' in ledger):
        errors.append('網羅の照合表の場所（coverage）か、無い理由（coverage_none_reason）の、どちらか一方を書く')
    elif 'coverage' in ledger:
        if 'fixed_values' in ledger:
            errors.append('fixed_values が 2 か所にある。網羅の照合表のほうにだけ書く')
        if text(ledger['coverage']):
            errors += [f'網羅の照合表: {e}' for e in check_file(pathlib.Path(base) / ledger['coverage'], built=True)['errors']]
        else:
            errors.append('網羅の照合表の場所（coverage）が空')
    else:
        if not text(ledger['coverage_none_reason']):
            errors.append('網羅の照合表が無い理由（coverage_none_reason）が空')
        errors += fixed_values_errors(ledger.get('fixed_values'))
    return dict(ok=not errors, errors=errors, tell_first=tell)


if __name__ == '__main__':
    try:
        path = pathlib.Path(sys.argv[1])
        result = show_check(json.loads(path.read_text(encoding='utf-8')), path.parent)
    except (OSError, ValueError) as exc:
        result = dict(ok=False, errors=[f'照合表を読めない: {exc}'], tell_first=[])
    print(json.dumps(result, indent=2, ensure_ascii=False))
    sys.exit(0 if result['ok'] else 1)
