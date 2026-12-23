import copy, json, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from plan import plan, stack
from show_check import show_check
from coverage_check import coverage_check

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXAMPLES = ROOT / 'examples'
SKILLS_ROOT = ROOT.parent

assertions = 0


def check(cond, msg=''):
    global assertions
    assert cond, msg
    assertions += 1


cases = [
    (dict(routes=['surface-review'], valid=['surface']), ['ux-inspect']),
    (dict(routes=['redesign'], valid=['flow', 'tokens', 'decisions', 'content']), ['ux-render']),
    (dict(routes=['extend'], valid=['ia']), ['ux-flow']),
    (dict(routes=['automation'], valid=['rules', 'target']), ['ux-subtract', 'ux-delegate']),
    (dict(routes=['prototype'], valid=['question', 'decisions', 'content']), ['ux-probe']),
    (
        dict(
            routes=['redesign'],
            valid=['flow', 'ia', 'tokens', 'rules', 'target', 'work', 'authority'],
            changed=['rules'],
            depends={'work': ['rules'], 'authority': ['work'], 'flow': ['authority', 'ia']},
            extra={'flow': ['authority']},
        ),
        ['ux-observe', 'ux-actors', 'ux-model', 'ux-decision', 'ux-subtract', 'ux-delegate', 'ux-flow', 'ux-render'],
    ),
    (dict(routes=['touch-up'], valid=['surface', 'scope']), ['ux-style', 'ux-render']),
]

for i, (c, expected) in enumerate(cases, start=1):
    check(plan(c)['candidate_order'] == expected, f'case{i} failed')
    ex = EXAMPLES / f'case{i}.json'
    if ex.exists():
        assert json.loads(ex.read_text(encoding='utf-8')) == c, f'example case{i}.json mismatch'

check(plan(dict(routes=['field-test'], valid=['surface']))['missing'] == ['task'])
check(plan(dict(routes=['touch-up'], valid=['surface']))['missing'] == ['scope'])
check(plan(dict(routes=['touch-up'], valid=['scope', 'tokens']))['candidate_order'] == ['ux-render'])
check(plan(dict(routes=['touch-up', 'surface-review'], valid=['surface', 'scope']))['candidate_order'] == ['ux-inspect', 'ux-style', 'ux-render'])
for c in (
    dict(routes=['touch-up', 'redesign'], valid=['surface', 'scope']),
    dict(routes=['touch-up'], valid=['surface', 'scope'], changed=['flow']),
    dict(routes=['touch-up'], valid=['surface', 'scope'], changed=['ia']),
    dict(routes=['touch-up'], valid=['surface', 'scope'], extra={'mock': ['flow']}),
    dict(routes=['touch-up'], valid=['surface', 'scope'], extra={'flow': ['authority']}),
):
    check('ux-flow' in plan(c)['candidate_order'])
check('ux-delegate' in plan(c)['candidate_order'])
check(plan(dict(routes=['touch-up'], valid=['surface', 'scope', 'tokens'], changed=['tokens']))['candidate_order'] == ['ux-style', 'ux-render'])
check('ux-flow' in plan(dict(routes=['redesign'], valid=['mock', 'surface', 'tokens'], depends={'mock': ['scope', 'tokens']}))['candidate_order'])
check(plan(dict(routes=['touch-up'], valid=['surface', 'scope', 'issues'], changed=['surface'], depends={'issues': ['surface']}))['candidate_order'] == ['ux-style', 'ux-render'])
check(plan(dict(routes=['surface-review'], valid=['surface', 'scope'], depends={'surface': ['scope']}))['missing'] == [])
for c in (
    dict(routes=['touch-up'], valid=['flow', 'scope', 'tokens'], changed=['surface'], depends={'flow': ['surface']}),
    dict(routes=['touch-up'], valid=['ia', 'scope', 'tokens'], changed=['surface'], depends={'ia': ['surface']}),
):
    check('ux-flow' in plan(c)['candidate_order'])

# v0.3: implicit standard requires propagation when depends entry is omitted
res_implicit = plan(dict(routes=['extend'], valid=['flow', 'ia'], changed=['ia']))
check('ux-flow' in res_implicit['candidate_order'] and 'flow' in res_implicit['recheck'], 'implicit requires propagation failed')
res_implicit_tu = plan(dict(routes=['touch-up'], valid=['flow', 'scope', 'tokens'], changed=['ia']))
check('ux-flow' in res_implicit_tu['candidate_order'], 'touch-up implicit requires propagation failed')

# v0.4: 決めたことと中身が無いまま作らない
check(set(plan(dict(routes=['prototype'], valid=['question']))['missing']) == {'decisions', 'content'})
check(set(plan(dict(routes=['redesign'], valid=['flow', 'tokens']))['missing']) == {'decisions', 'content'})
check(plan(dict(routes=['touch-up'], valid=['surface', 'scope']))['missing'] == [])
ready = ['flow', 'tokens', 'decisions', 'content', 'mock']
for dep in ({}, {'mock': ['flow', 'tokens']}):
    for k in ('decisions', 'content'):
        check(plan(dict(routes=['redesign'], valid=ready, changed=[k], depends=dep))['candidate_order'] == ['ux-render'], f'{k} の変更が mock に伝わらない')
check(plan(dict(routes=['touch-up'], valid=['scope', 'tokens', 'mock'], changed=['decisions'], depends={'mock': ['scope', 'tokens']}))['recheck'] == [])

check(plan(dict(routes=['prototype'], valid=['prototype'], changed=['decisions'], depends={'prototype': ['scope']}))['recheck'] == ['prototype'])

for c, want in (
    (dict(routes=['touch-up'], valid=['scope', 'tokens']), []),
    (dict(routes=['touch-up'], valid=['scope', 'tokens'], changed=['decisions']), ['mock']),
    (dict(routes=['redesign']), ['mock']),
    (dict(routes=['prototype']), ['prototype']),
):
    check(plan(c)['show_check'] == want)

ledger = json.loads((EXAMPLES / 'ledger1.json').read_text(encoding='utf-8'))
good = show_check(ledger)
check(good['ok'] and len(good['tell_first']) == 3)
for bad in ({}, [], None, {'sources': [{'kind': []}], 'decisions': [{'id': {}, 'status': []}], 'content': [{'kind': 1}], 'name': {'scope': 3}}):
    check(not show_check(bad)['ok'])


def broken(edit):
    x = copy.deepcopy(ledger)
    edit(x)
    return not show_check(x)['ok']


for label, edit in {
    '前の版を見ていない': lambda x: x['sources'].pop(3),
    '拾った決定を書き忘れた': lambda x: x['decisions'].pop(0),
    '番号があるのに読んだ場所がない': lambda x: (x['sources'][0].pop('ref'), x['sources'][0].update(none_reason='無い')),
    '拾った番号を書いていない': lambda x: x['sources'][0].pop('ids'),
    '出どころにない決定': lambda x: x['decisions'][0].update(id='D-9'),
    '番号が重なる': lambda x: x['decisions'][1].update(id='D-1'),
    '扱いが未定': lambda x: x['decisions'][0].pop('status'),
    '入れた場所がない': lambda x: x['decisions'][0].pop('where'),
    '調べずに後回し': lambda x: x['decisions'][1].pop('tried'),
    '本人の答えなしでやめた': lambda x: x['decisions'][2].pop('approval'),
    '中身の表がない': lambda x: x.pop('content'),
    '中身が少ない': lambda x: x['content'][0].update(shown=7, with_media=7),
    '画像がない': lambda x: x['content'][0].pop('media_reason'),
    '名前が範囲に合わない': lambda x: x['name'].update(covers=['点検']),
}.items():
    check(broken(edit), f'見逃した: {label}')

# 同じ種類の出どころが 2 行あっても、どちらの番号も落とさない
rest = [{'kind': k, 'none_reason': '無い'} for k in ('requirements', 'field', 'previous')]
for pair, ok in (
    ([{'ref': 'A', 'ids': ['D1']}, {'ref': 'B', 'ids': []}], False),
    ([{'ref': 'A', 'ids': []}, {'ids': ['D1']}], False),
    ([{'ref': 'A', 'ids': []}, {'none_reason': '無い', 'ids': ['D1']}], False),
    ([{'ref': 'A', 'ids': []}, {'ref': 'B', 'ids': []}], True),
):
    check(show_check(dict(
        sources=[dict(kind='answers', **s) for s in pair] + rest, no_decisions_reason='無い',
        content=[dict(kind='表', basis='F', real=1, shown=1, with_media=1)],
        name=dict(label='表', scope=['表'], covers=['表']),
        coverage_none_reason='無い', fixed_values=dict(ref='v1', values=[]),
    ))['ok'] == ok)


# v0.5: (1) valid に中間成果 flow が無くても ia 変更が mock へ推移伝播する
res_trans = plan(dict(routes=['redesign'], valid=['ia', 'mock', 'tokens', 'decisions', 'content'], changed=['ia']))
check('mock' in res_trans['recheck'] and 'ux-flow' in res_trans['candidate_order'] and 'ux-render' in res_trans['candidate_order'], 'transitive upstream propagation failed')
# scope 由来の mock には ia 変更を誤伝播させない（touch-up 互換）
res_scope_iso = plan(dict(routes=['touch-up'], valid=['scope', 'tokens', 'mock'], changed=['ia'], depends={'mock': ['scope', 'tokens']}))
check(res_scope_iso['recheck'] == [], 'scope mock should not be invalidated by ia when flow is not a dep')

# v0.5: (2) coverage_check 出力フラグ
for c, want in (
    (dict(routes=['touch-up'], valid=['scope', 'tokens']), []),
    (dict(routes=['surface-review'], valid=['surface']), []),
    (dict(routes=['extend'], valid=['ia']), ['flow']),
    (dict(routes=['new-service']), ['flow']),
):
    check(plan(c)['coverage_check'] == want, f'coverage_check flag mismatch for {c}')

# v0.5: (3) show_check が name.scope の空文字・空白を拒否する
for bad_scope in ([''], ['点検', ''], ['点検', '   '], [123]):
    bad_l = copy.deepcopy(ledger)
    bad_l['name']['scope'] = bad_scope
    bad_l['name']['covers'] = bad_scope
    check(not show_check(bad_l)['ok'], f'show_check missed bad scope: {bad_scope}')

# v0.5: (4) coverage_check.py 正常・故障注入テスト一式
cov = json.loads((EXAMPLES / 'coverage1.json').read_text(encoding='utf-8'))
cov_good = coverage_check(cov)
check(cov_good['ok'] and cov_good['summary']['mvp_stories'] == 5 and cov_good['summary']['mvp_ops'] == 9, f'coverage1 failed: {cov_good}')
for bad_cov in ({}, [], None):
    check(not coverage_check(bad_cov)['ok'])


def cov_broken(edit):
    x = copy.deepcopy(cov)
    edit(x)
    return not coverage_check(x)['ok']


for label, edit in {
    '時期 exit が理由なしで空': lambda x: x['story_map']['stories'].pop(5),
    'later ストーリーに理由なし': lambda x: x['story_map']['stories'][5].pop('reason'),
    'ストーリー ID 重複': lambda x: x['story_map']['stories'][1].update(id='S-1'),
    'OOUX 操作が空欄': lambda x: x['objects'][0]['operations'].pop('cancel'),
    'OOUX mvp 操作にロールなし': lambda x: x['objects'][0]['operations']['create'].update(roles=[]),
    'OOUX na 操作に理由なし': lambda x: x['objects'][1]['operations']['suspend'].pop('reason'),
    'MVP ストーリーがフロー未接続': lambda x: x['flows'][2]['covers_stories'].clear(),
    'OOUX 必須操作がフロー未接続': lambda x: x['flows'][2]['covers_ops'].remove('申請書.cancel'),
    'フローが存在しない操作を参照': lambda x: x['flows'][0]['covers_ops'].append('申請書.unknown'),
    'エッジケース conflict 未検討': lambda x: x['edge_cases'].pop('conflict'),
    'エッジケースが存在しないフロー参照': lambda x: x['edge_cases']['empty_state'].update(handled_in=['F-99']),
    '実在アプリ照合の根拠・理由なし': lambda x: x['reference_check'].clear(),
}.items():
    check(cov_broken(edit), f'coverage_check 見逃した: {label}')

# stage_none_reasons を書けば空の時期も正当に通る
cov_with_reason = copy.deepcopy(cov)
cov_with_reason['story_map']['stories'].pop(5)
cov_with_reason['story_map']['stage_none_reasons']['exit'] = '単発イベント用途で終了処理が存在しない'
check(coverage_check(cov_with_reason)['ok'], 'stage_none_reasons should allow empty stage')

# v0.6: 項目ごとの決める人と、固定で書いた値の照合
check(coverage_check(cov, built=True)['ok'] and cov_good['summary']['fixed_values'] == 2 and cov_good['not_checked'] == [])


def cov_errors(edit, built=False):
    x = copy.deepcopy(cov)
    edit(x)
    return coverage_check(x, built)['errors']


# 狙った理由だけで止まることを、文面で確かめる
for label, edit, want in (
    ('項目が 1 件もない', lambda x: x['objects'][0].pop('attributes'), 'attributes'),
    ('項目に名前がない', lambda x: x['objects'][0]['attributes'][0].pop('name'), 'name'),
    ('項目の名前が重複', lambda x: x['objects'][0]['attributes'][1].update(name='内容'), '重複'),
    ('項目に決める人がない', lambda x: x['objects'][0]['attributes'][0].pop('set_by'), 'set_by'),
    ('項目の決める人が空', lambda x: x['objects'][0]['attributes'][0].update(set_by=[]), 'set_by'),
    ('項目に決める場所がない', lambda x: x['objects'][0]['attributes'][0].pop('where'), 'where'),
    ('項目に決める人も固定の理由もない', lambda x: x['objects'][0]['attributes'][2].pop('fixed_reason'), 'どちらか一方'),
    ('項目の固定の理由が空', lambda x: x['objects'][0]['attributes'][2].update(fixed_reason=' '), 'fixed_reason'),
    ('項目に決める人と固定の理由の両方', lambda x: x['objects'][0]['attributes'][0].update(fixed_reason='仮'), 'どちらか一方'),
    ('固定値に対応も理由もない', lambda x: x['fixed_values']['values'][0].pop('attribute'), 'どちらか一方'),
    ('固定値の理由が空', lambda x: x['fixed_values']['values'][1].update(fixed_reason=''), 'fixed_reason'),
    ('固定値に対応と理由の両方', lambda x: x['fixed_values']['values'][0].update(fixed_reason='仮'), 'どちらか一方'),
    ('固定値が無い項目を参照', lambda x: x['fixed_values']['values'][0].update(attribute='連絡先.電話番号'), '連絡先.電話番号'),
    ('固定値の見つけた場所がない', lambda x: x['fixed_values']['values'][0].pop('found_in'), 'found_in'),
    ('洗い出した試作が分からない', lambda x: x['fixed_values'].pop('ref'), 'ref'),
    ('洗い出した一覧がない', lambda x: x['fixed_values'].pop('values'), 'values'),
    ('fixed_values が null', lambda x: x.update(fixed_values=None), 'fixed_values'),
):
    errs = cov_errors(edit)
    check(errs and all(want in e for e in errs), f'coverage_check 見逃したか別の理由で止まった: {label}: {errs}')


def reason_instead(x):
    v = x['fixed_values']['values'][0]
    v.pop('attribute')
    v.update(fixed_reason='法令で決まっている分類')


check(cov_errors(reason_instead, built=True) == [], '固定の理由があれば通る')

# 洗い出しがまだ（試作の前は通り、試作の後は止まる）と、洗い出して 0 件を区別する
not_yet = copy.deepcopy(cov)
not_yet.pop('fixed_values')
res = coverage_check(not_yet)
check(res['ok'] and len(res['not_checked']) == 1 and res['summary']['fixed_values'] is None)
check(not coverage_check(not_yet, built=True)['ok'])
none_found = copy.deepcopy(cov)
none_found['fixed_values']['values'] = []
res = coverage_check(none_found, built=True)
check(res['ok'] and res['not_checked'] == [] and res['summary']['fixed_values'] == 0)

# 数・真偽値も値として受ける。空と null は受けない
for v, ok in ((20, True), (0, True), (1.5, True), (True, True), (False, True), ('', False), (None, False), ([], False)):
    errs = cov_errors(lambda x: x['fixed_values']['values'][0].update(value=v))
    check((errs == []) == ok, f'value={v!r}: {errs}')

# 決める人は、ストーリーか操作の役割か「システム」に限る
errs = cov_errors(lambda x: x['objects'][0]['attributes'][0].update(set_by=['申請者', '存在しない役割']))
check(len(errs) == 1 and '存在しない役割' in errs[0], errs)
check(cov_errors(lambda x: x['objects'][0]['operations']['read']['roles'].append('監査人') or x['objects'][0]['attributes'][0].update(set_by=['監査人'])) == [])
check(cov_errors(lambda x: x['objects'][0]['attributes'][0].update(set_by='システム')) != [], 'set_by は配列で書く')
errs = cov_errors(lambda x: x['objects'][0]['operations'].update(typo=dict(roles=['架空担当'])) or x['objects'][0]['attributes'][0].update(set_by=['架空担当']))
check(len(errs) == 1 and '架空担当' in errs[0], f'8 つ以外の操作に書いた役割を認めた: {errs}')
errs = cov_errors(lambda x: x['fixed_values']['values'][0].update(set_by=['申請者'], where='別の画面'))
check(len(errs) == 1 and 'set_by・where' in errs[0], f'項目と食い違う決める人を書けた: {errs}')


# 「A.B」の「C」と「A」の「B.C」は別の項目。文字での参照だけがあいまい
def dotted(x, ref):
    for o, name, attr in zip(x['objects'], ('A.B', 'A'), ('C', 'B.C')):
        old = o['name']
        o['name'] = name
        o['attributes'][0]['name'] = attr
        for f in x['flows']:
            f['covers_ops'] = [name + c[len(old):] if c.startswith(old + '.') else c for c in f['covers_ops']]
    x['fixed_values']['values'][0]['attribute'] = ref


check(cov_errors(lambda x: dotted(x, 'A.申請の分類')) == [], '点を含む名前を重複と間違えた')
errs = cov_errors(lambda x: dotted(x, 'A.B.C'))
check(len(errs) == 1 and 'あいまい' in errs[0], errs)

# 型が違っても、落ちずにエラーで返す
for bad_type in ([], {}, 1, None):
    for edit in (
        lambda x: x['story_map']['stories'][0].update(stage=bad_type),
        lambda x: x['story_map']['stories'][0].update(slice=bad_type),
        lambda x: x['objects'][0]['operations']['create'].update(status=bad_type),
    ):
        check(cov_errors(edit) != [], f'型の違いを見逃した: {bad_type!r}')


# 見せる前の検査から、固定値の検査が必ず動く
def show_errors(edit, base='.'):
    x = copy.deepcopy(ledger)
    edit(x)
    return show_check(x, base)['errors']


def use_table(x, place='coverage1.json'):
    x.pop('coverage_none_reason')
    x.pop('fixed_values')
    x.update(coverage=place)


check(show_errors(use_table, EXAMPLES) == [], '網羅の照合表があれば、一覧はその中だけでよい')
for label, edit, want in (
    ('照合表の場所も無い理由もない', lambda x: x.pop('coverage_none_reason'), 'coverage'),
    ('照合表の場所と無い理由の両方', lambda x: x.update(coverage='coverage1.json'), 'どちらか一方'),
    ('照合表が無い理由が空', lambda x: x.update(coverage_none_reason=' '), 'coverage_none_reason'),
    ('照合表の場所が空', lambda x: use_table(x, ''), 'coverage'),
    ('照合表が読めない', lambda x: use_table(x, 'no-such-file.json'), '読めない'),
    ('一覧が 2 か所', lambda x: use_table(x) or x.update(fixed_values=ledger['fixed_values']), '2 か所'),
    ('照合表が無く、洗い出しもない', lambda x: x.pop('fixed_values'), 'まだ'),
    ('照合表が無く、値に決める人も理由もない', lambda x: x['fixed_values']['values'][1].pop('fixed_reason'), 'どちらか一方'),
    ('照合表が無いのに、項目を指した', lambda x: x['fixed_values']['values'][0].update(attribute='存在しない.項目'), 'attribute'),
    ('照合表が無く、値に決める場所がない', lambda x: x['fixed_values']['values'][0].pop('where'), 'where'),
):
    errs = show_errors(edit, EXAMPLES)
    check(len(errs) == 1 and want in errs[0], f'show_check 見逃したか別の理由で止まった: {label}: {errs}')
check(show_errors(lambda x: x['fixed_values'].update(values=[])) == [], '洗い出して 0 件なら通る')

# 申告漏れ: 分類・担当・連絡先・「店長に知らせる」印を固定で書いたのに、どれも申告していない
accident = copy.deepcopy(cov)
accident.pop('fixed_values')
accident['objects'][1]['attributes'].pop(1)
listed_values = [
    dict(value='作業の種類 6 つ', found_in='データのファイル', attribute='作業.種類'),
    dict(value='整備士 4 人', found_in='画面のコード', attribute='整備士.名前'),
    dict(value='電話の受付 10〜18 時', found_in='画面の文', attribute='連絡先.時間'),
    dict(value=False, found_in='予約の「店長に知らせる」印', attribute='予約.店長に知らせる'),
]
with tempfile.TemporaryDirectory() as tmp:
    def shown(table):
        (pathlib.Path(tmp) / 'table.json').write_text(json.dumps(table, ensure_ascii=False), encoding='utf-8')
        return show_errors(lambda x: use_table(x, 'table.json'), tmp)

    check(coverage_check(accident)['ok'], '試作の前の検査だけなら通る')
    errs = shown(accident)
    check(len(errs) == 1 and 'fixed_values' in errs[0], f'申告なしで見せられた: {errs}')
    accident['fixed_values'] = dict(ref='試作 v1', values=listed_values)
    errs = shown(accident)
    check(len(errs) == 4 and all(any(v['attribute'] in e for e in errs) for v in listed_values), f'挙げ忘れた対象を見逃した: {errs}')
    for v in listed_values:
        name, attr = v['attribute'].split('.')
        accident['objects'].append(dict(
            name=name, attributes=[dict(name=attr, set_by=['管理者'], where='設定画面')],
            operations=copy.deepcopy(cov['objects'][1]['operations'])))
        accident['flows'][0]['covers_ops'] += [f'{name}.{op}' for op in ('create', 'read', 'update')]
    check(shown(accident) == [], '対象と決める人を書けば通る')

for n in stack['playbooks']:
    plan(dict(routes=[n]))
assert set(sum([v['legacy'] for v in stack['skills'].values()], [])) == set(range(1, 25))

ux_mode_text = (ROOT / 'SKILL.md').read_text(encoding='utf-8')
assert 'name: ux-mode' in ux_mode_text
assert 'disable-model-invocation: true' not in ux_mode_text
assert any(line.startswith('# ') for line in ux_mode_text.splitlines()), 'missing H1 in ux-mode'

for name in stack['skills']:
    sp = SKILLS_ROOT / f'ux-{name}' / 'SKILL.md'
    assert sp.exists(), f'missing {sp}'
    txt = sp.read_text(encoding='utf-8')
    assert f'name: ux-{name}' in txt, f'bad name in {sp}'
    assert 'disable-model-invocation: true' in txt, f'missing disable-model-invocation in {sp}'
    assert any(line.startswith('# ') for line in txt.splitlines()), f'missing H1 in {sp}'

print(f'{assertions} planner assertions OK; {len(stack["playbooks"])} routes resolved; 24 steps covered; 20 skills frontmatter+H1 verified (1 exposed + 19 on-demand)')
