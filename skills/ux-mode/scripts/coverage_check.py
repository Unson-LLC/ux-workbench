"""上流の抜け漏れ検査。固定で書いた値の照合も行う（試作ができた後は --built で必須）。洗い出し漏れそのものは分からない。ストーリーマップ（役割×時期）× OOUX（オブジェクト×ライフサイクル操作）× フロー・エッジケースの照合表（JSON）を読み、抜けがあれば 1 で終わる。"""
import argparse, json, pathlib, sys

STAGES = {
    'onboarding': '初回導入・開始前',
    'daily': '日常運用',
    'exception': '割込み・例外対応',
    'handover': '引継ぎ・権限移譲',
    'exit': '終了・解約・アーカイブ',
}
SLICES = ('mvp', 'later', 'out')
LIFECYCLE_OPS = {
    'create': '作成',
    'read': '閲覧・検索',
    'update': '編集・更新',
    'suspend': '停止・保留',
    'cancel': '取消・やり直し',
    'resume': '再開',
    'archive': '終了・アーカイブ',
    'export': '出力・引継ぎ',
}
OP_STATUS = ('mvp', 'later', 'na')
EDGE_CASES = {
    'empty_state': '初回・空状態',
    'unauthorized': '権限不足',
    'interrupted': '通信断・途中離脱',
    'cancel_undo': '取消・戻し',
    'conflict': '重複・競合',
}


SYSTEM = 'システム'  # 自動で決まる項目の set_by
NOT_LISTED = '固定で書いた値の洗い出し（fixed_values）がまだ。0 件だったなら values を空の一覧にする'


def text(v):
    return isinstance(v, str) and bool(v.strip())


def text_list(v):
    return isinstance(v, list) and all(text(x) for x in v)


def rows(v):
    return [r if isinstance(r, dict) else {} for r in v] if isinstance(v, list) else []


def one_way(row, setting):
    # 設定できる（setting）か、固定の理由（fixed_reason）か、ちょうど一方だけが書いてあるか
    return any(k in row for k in setting) != ('fixed_reason' in row)


def decided_errors(row, label, roles=None):
    # 誰がどこで決めるか、固定の理由か。roles があれば、決める人がその中にいるかも見る
    if not one_way(row, ('set_by', 'where')):
        return [f'{label}: 誰がどこで決めるか（set_by と where）か、固定の理由（fixed_reason）の、どちらか一方を書く']
    if 'fixed_reason' in row:
        return [] if text(row['fixed_reason']) else [f'{label}: 固定の理由（fixed_reason）が空']
    errors = []
    set_by = row.get('set_by')
    if not text_list(set_by) or not set_by:
        errors.append(f'{label}: 決める人（set_by）がない。役割の一覧で書く')
    elif roles is not None:
        for r in set_by:
            if r not in roles:
                errors.append(f'{label}: 決める人（set_by）の「{r}」が、ストーリーにも操作の役割にもない')
    if not text(row.get('where')):
        errors.append(f'{label}: 決める場所（where）がない')
    return errors


def fixed_values_errors(fv, attrs=None):
    """固定で書いた値の一覧を見る。attrs は (対象, 項目) の集合。照合表が無いとき（None）は、値ごとに set_by と where を直接書く。"""
    if fv is None:
        return [NOT_LISTED]
    errors = []
    fv = fv if isinstance(fv, dict) else {}
    if not text(fv.get('ref')):
        errors.append('fixed_values: 洗い出した試作の場所と版（ref）がない')
    if not isinstance(fv.get('values'), list):
        errors.append('fixed_values: 洗い出した値の一覧（values）がない。0 件なら空の一覧にする')
    for i, v in enumerate(rows(fv.get('values')), start=1):
        value = v.get('value')
        known = text(value) or isinstance(value, (int, float))  # 真偽値も int に含まれる
        shown = value if isinstance(value, str) else json.dumps(value)
        label = f'固定値「{shown}」' if known else f'固定値 {i}'
        if not known or not text(v.get('found_in')):
            errors.append(f'{label}: 値（value）か見つけた場所（found_in）がない')
        extra = [k for k in (('attribute',) if attrs is None else ('set_by', 'where')) if k in v]
        if extra:
            errors.append(f'{label}: {"・".join(extra)} はここに書かない。' + ('網羅の照合表が無いので、set_by と where を書く' if attrs is None else '決める人と場所は、objects の項目に書く'))
        elif attrs is None or 'fixed_reason' in v and 'attribute' not in v:
            errors += decided_errors(v, label)
        elif not one_way(v, ('attribute',)):
            errors.append(f'{label}: 設定する項目（attribute）か、固定の理由（fixed_reason）の、どちらか一方を書く')
        else:
            hits = [a for a in attrs if '.'.join(a) == v['attribute']]
            if not hits:
                errors.append(f'{label}: objects にない項目 {v["attribute"]} を参照している')
            elif len(hits) > 1:
                errors.append(f'{label}: 項目 {v["attribute"]} があいまい（{len(hits)} 通りに読める）。対象か項目の名前を変える')
    return errors


def coverage_check(spec, built=False):
    errors = []
    not_checked = []
    deferred = []
    if not isinstance(spec, dict):
        return dict(ok=False, errors=['網羅照合表の形が違う（JSON のオブジェクトにする）'], not_checked=[], summary={})

    # 1. Story Map (role x stage backbone + mvp/later/out slice)
    story_map = spec.get('story_map') if isinstance(spec.get('story_map'), dict) else {}
    stage_notes = story_map.get('stage_none_reasons') if isinstance(story_map.get('stage_none_reasons'), dict) else {}
    stories = rows(story_map.get('stories'))
    if not stories:
        errors.append('story_map.stories が 1 件もない')

    story_ids = []
    mvp_stories = set()
    covered_stages = set()
    for i, s in enumerate(stories, start=1):
        sid = s.get('id')
        label = s.get('title') if text(s.get('title')) else f'ストーリー {i}'
        if not text(sid):
            errors.append(f'{label}: ストーリー ID（id）がない')
        else:
            story_ids.append(sid)
        if not text(s.get('role')) or not text(s.get('title')):
            errors.append(f'{label}: 役割（role）かタイトル（title）がない')
        stage = s.get('stage')
        if not text(stage) or stage not in STAGES:
            errors.append(f'{label}: 時期（stage）が許可値（{"/".join(STAGES)}）にない')
        else:
            covered_stages.add(stage)
        sl = s.get('slice')
        if sl not in SLICES:
            errors.append(f'{label}: スライス（slice: mvp / later / out）が未定義')
        elif sl == 'mvp':
            if text(sid):
                mvp_stories.add(sid)
        else:
            if not text(s.get('reason')):
                errors.append(f'{label}: {sl} にした理由（reason）がない')
            deferred.append(f'story:{sid or i}({sl}): {label}')

    if len(set(story_ids)) != len(story_ids):
        errors.append('story_map.stories の id が重複している')
    all_story_ids = set(story_ids)

    for st_key, st_label in STAGES.items():
        if st_key not in covered_stages and not text(stage_notes.get(st_key)):
            errors.append(f'ストーリーマップの時期「{st_label}（{st_key}）」が空。該当なしなら stage_none_reasons.{st_key} に理由を書く')

    # 2. OOUX Matrix (object x 8 lifecycle ops x roles)
    objects = rows(spec.get('objects'))
    if not objects:
        errors.append('objects（OOUX 対象一覧）が 1 件もない')

    obj_names = []
    mvp_ops = set()
    all_ops = set()
    all_attrs = set()
    cells = [c for o in objects if isinstance(o.get('operations'), dict) for k, c in o['operations'].items() if k in LIFECYCLE_OPS and isinstance(c, dict)]
    roles_known = {SYSTEM} | {s['role'] for s in stories if text(s.get('role'))}
    roles_known |= {r for c in cells if text_list(c.get('roles')) for r in c['roles']}
    for i, o in enumerate(objects, start=1):
        oname = o.get('name')
        if not text(oname):
            errors.append(f'オブジェクト {i}: 名前（name）がない')
            continue
        obj_names.append(oname)
        attrs = rows(o.get('attributes'))
        if not attrs:
            errors.append(f'{oname}: 項目（attributes）が 1 件もない')
        for j, a in enumerate(attrs, start=1):
            if not text(a.get('name')):
                errors.append(f'{oname} の項目 {j}: 名前（name）がない')
                continue
            attr_id = f'{oname}.{a["name"]}'
            if (oname, a['name']) in all_attrs:
                errors.append(f'{attr_id}: 項目の名前が重複している')
            all_attrs.add((oname, a['name']))
            errors += decided_errors(a, attr_id, roles_known)
        ops = o.get('operations') if isinstance(o.get('operations'), dict) else {}
        for op_key, op_label in LIFECYCLE_OPS.items():
            op_id = f'{oname}.{op_key}'
            all_ops.add(op_id)
            cell = ops.get(op_key)
            if not isinstance(cell, dict):
                errors.append(f'{oname} の操作「{op_label}（{op_key}）」が未定義（空欄禁止）')
                continue
            st = cell.get('status')
            if st not in OP_STATUS:
                errors.append(f'{op_id}: status（mvp / later / na）が未定義')
            elif st == 'mvp':
                roles = cell.get('roles')
                if not text_list(roles) or not roles:
                    errors.append(f'{op_id}: mvp 操作に実行ロール（roles）がない')
                mvp_ops.add(op_id)
            else:
                if not text(cell.get('reason')):
                    errors.append(f'{op_id}: {st} にした理由（reason）がない')
                deferred.append(f'op:{op_id}({st})')

    if len(set(obj_names)) != len(obj_names):
        errors.append('objects の name が重複している')

    # 2b. Hard-coded values found in the prototype (absent = not listed yet, values: [] = listed and none)
    fv = spec.get('fixed_values')
    if 'fixed_values' not in spec and not built:
        not_checked.append(NOT_LISTED)
    else:
        errors += fixed_values_errors(fv, all_attrs)
    fixed_count = len(fv['values']) if isinstance(fv, dict) and isinstance(fv.get('values'), list) else None

    # 3. Flows cross-check against mvp_stories and mvp_ops
    flows = rows(spec.get('flows'))
    if not flows:
        errors.append('flows（ユーザーフロー一覧）が 1 件もない')

    flow_ids = []
    seen_stories = set()
    seen_ops = set()
    for i, f in enumerate(flows, start=1):
        fid = f.get('id')
        flabel = f.get('title') if text(f.get('title')) else f'フロー {i}'
        if not text(fid) or not text(f.get('title')):
            errors.append(f'{flabel}: id または title がない')
        else:
            flow_ids.append(fid)
        cs = f.get('covers_stories')
        co = f.get('covers_ops')
        if not text_list(cs):
            errors.append(f'{flabel}: covers_stories は空でない文字列配列にする')
        else:
            for sid in cs:
                if sid not in all_story_ids:
                    errors.append(f'{flabel}: 存在しないストーリー {sid} を参照している')
                seen_stories.add(sid)
        if not text_list(co):
            errors.append(f'{flabel}: covers_ops は文字列配列にする')
        else:
            for op_id in co:
                if op_id not in all_ops:
                    errors.append(f'{flabel}: 存在しないオブジェクト操作 {op_id} を参照している')
                seen_ops.add(op_id)

    if len(set(flow_ids)) != len(flow_ids):
        errors.append('flows の id が重複している')
    valid_flow_ids = set(flow_ids)

    for sid in sorted(mvp_stories - seen_stories):
        errors.append(f'MVP ストーリー {sid} がどのフローにも紐づいていない')
    for op_id in sorted(mvp_ops - seen_ops):
        errors.append(f'OOUX 必須操作 {op_id} がどのフローにも紐づいていない')

    # 4. Edge cases (5 mandatory dimensions)
    edges = spec.get('edge_cases') if isinstance(spec.get('edge_cases'), dict) else {}
    for ek, elabel in EDGE_CASES.items():
        ec = edges.get(ek)
        if not isinstance(ec, dict):
            errors.append(f'エッジケース「{elabel}（{ek}）」が未検討')
            continue
        handled = ec.get('handled_in')
        na_reason = ec.get('na_reason')
        if text_list(handled) and handled:
            unknown = [fid for fid in handled if fid not in valid_flow_ids]
            if unknown:
                errors.append(f'エッジケース {ek}: 存在しないフロー参照 {unknown}')
        elif not text(na_reason):
            errors.append(f'エッジケース「{elabel}（{ek}）」: 対応フロー（handled_in）か対象外理由（na_reason）がない')

    # 5. External app reference check
    ref = spec.get('reference_check') if isinstance(spec.get('reference_check'), dict) else {}
    if text(ref.get('source')):
        if not text_list(ref.get('checked_flows')) or not ref.get('checked_flows'):
            errors.append('reference_check: source があるのに照合したフロー（checked_flows）がない')
    elif not text(ref.get('none_reason')):
        errors.append('reference_check: 実在アプリ照合の出典（source）か未実施理由（none_reason）がない')

    return dict(
        ok=not errors,
        errors=errors,
        not_checked=not_checked,
        summary=dict(
            mvp_stories=len(mvp_stories),
            mvp_ops=len(mvp_ops),
            flows=len(valid_flow_ids),
            deferred_or_out_count=len(deferred),
            fixed_values=fixed_count,
        ),
    )


def check_file(path, built=False):
    try:
        return coverage_check(json.loads(pathlib.Path(path).read_text(encoding='utf-8')), built)
    except (OSError, ValueError) as exc:
        return dict(ok=False, errors=[f'網羅照合表を読めない: {exc}'], not_checked=[], summary={})


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('path')
    parser.add_argument('--built', action='store_true', help='試作ができた後。固定値の洗い出し（fixed_values）を必須にする')
    args = parser.parse_args()
    result = check_file(args.path, args.built)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    sys.exit(0 if result['ok'] else 1)
