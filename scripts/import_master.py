"""IPA公式Excelから基準番号・原文・版を保ったJSONを生成。"""
from read_xlsx import sheets
import json,re,hashlib,pathlib
root=pathlib.Path(__file__).resolve().parents[1]
def cells(row):return {re.sub(r'\d','',k):v for k,v in row.items()}
def category(req):
 if req.startswith('1-'):return '体制・ルール'
 if req.startswith('2-'):return '取引先'
 if req.startswith('3-1'):return '機器・情報の管理'
 if req.startswith('3-2'):return '脆弱性'
 return {'4-1':'ログイン・権限','4-2':'教育','4-3':'データ','4-4':'システム・機器の設定','4-5':'ネットワーク','5-1':'監視','5-2':'監視','6-1':'事故対応','7-1':'復旧'}['-'.join(req.split('-')[:2])]
criteria=[]; requirements={}
for _,rows in sheets(root/'data/sources/scs-400-v1.1.xlsx'):
 for row in rows:
  d=cells(row)
  if not re.fullmatch(r'\d-\d-\d+-\d+',d.get('L','')):continue
  req=d['F']; requirements[req]={'id':req,'name':d['I'],'officialText':d['J'],'category':category(req)}
  criteria.append({'id':d['L'],'requirementId':req,'title':d['I'],'officialText':d['M'],'level':3 if d['K']=='★3' else 4,'category':category(req)})
questions=[]
for _,rows in sheets(root/'data/sources/diagnosis-v4.xlsx'):
 for row in rows:
  d=cells(row); m=re.match(r'([123])-(\d+) (.+)',d.get('B',''))
  if m and d.get('C','').endswith('？') and int(m[2]) not in [q['number'] for q in questions]:
   questions.append({'id':m[1]+'-'+m[2],'number':int(m[2]),'part':int(m[1]),'title':m[3],'officialText':d['C']})
assert len(criteria)==153 and len(set(c['id'] for c in criteria))==153
assert sum(c['level']==3 for c in criteria)==81
assert len(requirements)==43 and len(questions)==25
assert [sum(q['part']==p for q in questions) for p in [1,2,3]]==[6,11,8]
master={'version':'SCS-400-v1.1-2026-10-29','source':'https://www.ipa.go.jp/security/scs/requirements-criteria.html','diagnosisVersion':'中小企業の情報セキュリティ対策ガイドライン 第4.0版（2026年6月文言修正版）','diagnosisSource':'https://www.ipa.go.jp/security/guide/sme/about.html','verifiedAt':'2026-12-07','sourceHashes':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (root/'data/sources').glob('*.xlsx')},'requirements':list(requirements.values()),'criteria':criteria,'questions':questions}
(root/'data/master.json').write_text(json.dumps(master,ensure_ascii=False,indent=2)+'\n')
print(f'基準 {len(criteria)}件（★3:81 / ★4追加:72）、要求事項43件、自社診断25問を検証しました')
