import json, sys, pathlib

STACK_PATH = pathlib.Path(__file__).resolve().parent.parent / 'references' / 'stack.json'
stack = json.loads(STACK_PATH.read_text(encoding='utf-8'))


def plan(case):
    skills = stack['skills']
    provider = {s['output']: n for n, s in skills.items()}
    have = set(case.get('valid', []))
    stale = set(case.get('changed', []))
    deps = case.get('depends', {})
    extra = case.get('extra', {})

    def effective_deps(k):
        standard = skills[provider[k]]['requires'] if k in provider else []
        if k not in deps:
            return standard
        # 決めたことと中身は、記録に書き忘れても失効を伝える。scope から作った mock だけは scope が受け持つ
        carry = [] if k == 'mock' and 'scope' in deps[k] else [a for a in ('decisions', 'content') if a in standard]
        return deps[k] + carry

    def effective_upstream(k, seen):
        # valid に中間成果が無い場合でも、標準依存・記録依存をたどって上流変更を伝播させる
        if k not in seen:
            seen.add(k)
            for a in effective_deps(k):
                effective_upstream(a, seen)
        return seen

    while True:
        new = {k for k in have if (effective_upstream(k, set()) - {k}) & stale}
        if new <= stale:
            break
        stale.update(new)

    run = []
    missing = []
    reuse = []
    done = set()
    built = set()          # 通常の経路で新しく作る試作・モック（見せる前に show_check が要る）
    built_flows = set()    # 通常の経路で新しく作るフロー（確定前に coverage_check が要る）

    def upstream(k, seen):
        # k 自身と、標準の依存・記録した依存をたどった上流
        if k not in seen:
            seen.add(k)
            for a in (skills[provider[k]]['requires'] if k in provider else []) + deps.get(k, []):
                upstream(a, seen)
        return seen

    def visit(k, path, light):
        if k in done:
            return
        if k in path:
            raise ValueError('cycle ' + str(path + [k]))
        # scope から作った mock は、軽い経路の中でだけ再利用できる
        if k in have - stale and (light or k != 'mock' or 'scope' not in deps.get(k, [])):
            reuse.append(k)
        elif k not in provider:
            missing.append(k)
        else:
            n = provider[k]
            for a in skills[n]['requires'] + extra.get(k, []):
                visit(light['replace'].get(a, a) if light else a, path + [k], light)
            run.append('ux-' + n)
            if k in ('mock', 'prototype') and not light:
                built.add(k)
            if k == 'flow' and not light:
                built_flows.add(k)
        done.add(k)

    # 軽い経路は、追加依存がなく、変更が表面の成果だけで、置き換える成果とその上流が失効していないときに限る。併用時は重い経路を先に解く
    books = [stack['playbooks'][r] for r in case['routes']]
    for book in sorted(books, key=lambda b: 'light' in b):
        light = book.get('light')
        if light and (
            any(extra.values())
            or set(case.get('changed', [])) - set(light['changed_ok'])
            or any(upstream(k, set()) & stale for k in light['replace'])
        ):
            light = None
        for g in book['goals']:
            visit(g, [], light)
    return dict(
        reuse=reuse,
        recheck=sorted(stale & have),
        missing=missing,
        candidate_order=run,
        show_check=sorted(built),
        coverage_check=sorted(built_flows),
    )


if __name__ == '__main__':
    case_path = pathlib.Path(sys.argv[1])
    print(json.dumps(plan(json.loads(case_path.read_text(encoding='utf-8'))), indent=2, ensure_ascii=False))
