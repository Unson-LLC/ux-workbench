"""UX Stack の Python を、まとめて1回で動かす。試験だけが使う。"""
import json, pathlib, sys, tempfile
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import coverage_check, plan, show_check
out = []
for job in json.load(sys.stdin):
    try:
        if job['kind'] == 'plan':
            r = plan.plan(job['input'])
        elif job['kind'] == 'coverage':
            r = coverage_check.coverage_check(job['input'], job['built'])
        else:
            with tempfile.TemporaryDirectory() as d:
                if job.get('coverage') is not None:
                    pathlib.Path(d, 'coverage.json').write_text(json.dumps(job['coverage']), encoding='utf-8')
                r = show_check.show_check(job['input'], d)
    except (ValueError, KeyError) as e:
        r = {'error': type(e).__name__}
    out.append(r)
print(json.dumps(out, ensure_ascii=False))
