"""IPA公式「★3・★4 自己評価等ガイド」アセスメントシート（SCS-410AP）から、
★3・★4の評価基準ごとの適合基準・自己評価方法・質問事項（回答欄）を取り出してJSONにする。
★3の基準は★3用シートから、★4で増える基準は★4用シートから取る（★3の基準の文は両シートで同じ）。
公式の文はそのまま保持し、milqa.側のやさしい説明は data/guidance/plain.json に別で持つ。"""
from read_xlsx import sheets
import json, re, hashlib, pathlib
root = pathlib.Path(__file__).resolve().parents[1]
src = root / 'data/sources/scs-410ap-v1.0.1.xlsx'
def col(row):
    return {re.sub(r'\d', '', k): v.strip() for k, v in row.items()}
def clean(s):
    return re.sub(r'\n\s*\n+$', '', s.replace('\r', '')).strip()
def load(title):
    for name, rows in sheets(src):
        if any(title in v for r in rows for v in r.values()):
            return rows
    raise SystemExit(title + ' が見つかりません')
def collect(rows, criteria):
    for row in rows:
        d = col(row)
        no = d.get('I', '')
        if not re.fullmatch(r'\d-\d-\d+-\d+', no):
            continue
        c = criteria.setdefault(no, {'id': no, 'requirementId': d.get('E', ''), 'conditions': [], 'methods': [], 'questions': []})
        for key, field in (('N', 'conditions'), ('O', 'methods'), ('Q', 'questions')):
            if d.get(key) and clean(d[key]) not in c[field]:
                c[field].append(clean(d[key]))
    return criteria
criteria = collect(load('【★3用】アセスメントシート'), {})
star4_sheet = collect(load('【★4用】アセスメントシート'), {})
master = json.loads((root / 'data/master.json').read_text())
star3 = [c['id'] for c in master['criteria'] if c['level'] == 3]
star4 = [c['id'] for c in master['criteria'] if c['level'] == 4]
assert sorted(criteria) == sorted(star3), set(criteria) ^ set(star3)
# ★4用シートには★3の基準も全部入っている。★4で増える基準だけを足す
assert set(star3) <= set(star4_sheet) and sorted(set(star4_sheet) - set(star3)) == sorted(star4)
for i in star4:
    criteria[i] = star4_sheet[i]
assert all(c['conditions'] and c['methods'] for c in criteria.values())
# 公式シート上、回答欄（質問事項）を持たない基準は 4-1-3-3 のみ（4-1-3-2 の回答で答える）
no_question = [i for i, c in criteria.items() if not c['questions']]
print('回答欄のない基準:', no_question)
assert '4-1-3-3' in no_question and len(no_question) == 2
out = {
    'version': 'SCS-410AP-v1.0.1-2026-12-01',
    'source': 'https://www.ipa.go.jp/security/scs/',
    'sourceHash': hashlib.sha256(src.read_bytes()).hexdigest(),
    'criteria': [criteria[i] for i in star3 + star4],
}
dest = root / 'data/guidance/official.json'
dest.parent.mkdir(exist_ok=True)
dest.write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
print(f'★3・★4の評価基準 {len(criteria)}件の適合基準・質問事項を書き出しました')
