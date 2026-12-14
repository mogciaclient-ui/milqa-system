import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isAvailable,summarize,draftSchema,statusesFor,statusLabel,answerDetails } from '../.test-build/lib/preparation/model.js';
import { guidanceFor,splitNumbered } from '../.test-build/lib/preparation/guidance.js';
import master from '../data/master.json' with { type: 'json' };
import plain from '../data/guidance/plain.json' with { type: 'json' };
import { objectPrefix } from '../.test-build/lib/preparation/storage.js';
import { PreparationRepository } from '../.test-build/lib/preparation/repository.js';
import { generateDraft,generationPrompt,restoreDraftIdentity,renderWord,renderPdf } from '../.test-build/lib/preparation/documents.js';
import { papers } from '../.test-build/lib/preparation/papers.js';
import { documentNames,documentKinds } from '../.test-build/lib/preparation/model.js';
const company=randomUUID(),job=randomUUID();
test('AI generation stays paused even if old provider settings remain, without making network requests',async()=>{
 const savedFetch=globalThis.fetch;
 const oldModel=process.env.MILQA_AI_MODEL,oldProject=process.env.GOOGLE_CLOUD_PROJECT;
 let requests=0;
 globalThis.fetch=async()=>{requests++;throw Error('AI must not be called');};
 process.env.MILQA_AI_MODEL='unapproved-model';process.env.GOOGLE_CLOUD_PROJECT='old-project';
 try{
  await assert.rejects(generateDraft({target:3,items:[],answers:[]},'policy','fixture',{contact:'',business:'',practices:''}),error=>error.status===503&&error.message.includes('一時停止'));
  assert.equal(requests,0);
 }finally{
  globalThis.fetch=savedFetch;
  if(oldModel===undefined)delete process.env.MILQA_AI_MODEL;else process.env.MILQA_AI_MODEL=oldModel;
  if(oldProject===undefined)delete process.env.GOOGLE_CLOUD_PROJECT;else process.env.GOOGLE_CLOUD_PROJECT=oldProject;
 }
});
test('documents become unavailable at the precise expiry, including invalid dates and unfinished/deleted jobs',()=>{
 const now=Date.now();
 assert.equal(isAvailable({status:'ready',expiresAt:new Date(now+1).toISOString()},now),true);
 for(const status of ['creating','failed','deleting','deleted'])assert.equal(isAvailable({status,expiresAt:new Date(now+1000).toISOString()},now),false);
 assert.equal(isAvailable({status:'ready',expiresAt:new Date(now).toISOString()},now),false);
 assert.equal(isAvailable({status:'ready',expiresAt:'invalid'},now),false);
 assert.throws(()=>objectPrefix('../other-company',job));
 assert.throws(()=>objectPrefix(company,'../other-document'));
});
test('checklist summaries count self answers and unanswered items separately',()=>{
 assert.deepEqual(summarize([{id:'a'},{id:'b'},{id:'c'}],[{itemId:'a',status:'done'},{itemId:'b',status:'unknown'},{itemId:'outside',status:'todo'}]),{done:1,partial:0,todo:0,unknown:1,na:0,unanswered:1});
});
test('company IDs cannot be supplied in preparation RPCs and user credentials are forwarded',async()=>{
 const requests=[];const repo=new PreparationRepository('own-session',{MILQA_CLOUD_ENABLED:'1',MILQA_SUPABASE_URL:'https://sviwrwzhpoqhmuwopftd.supabase.co',MILQA_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'},async(url,init)=>{assert.equal(new Headers(init.headers).get('authorization'),'Bearer own-session');assert.equal(init.redirect,'error');requests.push(JSON.parse(init.body));return Response.json({});});
 await repo.read();await repo.target(3,0);await repo.answer('item','na',null,{reason:'派遣社員を受け入れていない'});await repo.document(job);
 assert.deepEqual(requests,[{},{p_target:3,p_revision:0},{p_item:'item',p_status:'na',p_details:{reason:'派遣社員を受け入れていない'},p_expected:null},{p_id:job}]);
 assert.ok(requests.every(r=>!Object.keys(r).some(k=>k.includes('company'))));
});
test('AI receives factual statuses and no invented completed answers',()=>{
 const p=JSON.parse(generationPrompt({target:3,items:[{id:'a',title:'対策',description:'説明'},{id:'b',title:'不明',description:'説明'}],answers:[{itemId:'a',status:'todo'}]},'policy','会社A',{contact:'',business:'',practices:''}));
 assert.equal(p.checklist[0].status,'できていない');assert.equal(p.checklist[1].status,'未回答');assert.equal(p.companyName,'{{MILQA_COMPANY}}');
});
test('company and contact values stay local and are inserted literally after generation',()=>{
 const company='会社(A)$&',contact='担当[テスト]';
 const prompt=generationPrompt({target:3,items:[],answers:[]},'policy',company,{contact,business:`${company}の事業`,practices:`${contact}が確認`});
 assert.ok(!prompt.includes(company));assert.ok(!prompt.includes(contact));
 const draft=restoreDraftIdentity({title:'{{MILQA_COMPANY}} 基本方針',sections:[{heading:'責任者',text:'{{MILQA_CONTACT}}が{{MILQA_COMPANY}}の準備を確認する。'}]},company,contact);
 assert.equal(draft.title,`${company} 基本方針`);assert.equal(draft.sections[0].text,`${contact}が${company}の準備を確認する。`);
});
test('Japanese draft produces real Word and PDF files without document storage or uploaded originals',async()=>{
 const draft=draftSchema.parse({title:'情報セキュリティ基本方針',sections:[{heading:'確認事項',text:'【要確認】実施している対策を確認してください。\nこれは利用者確認用の下書きです。'}]});
 const word=await renderWord(draft);assert.equal(word.subarray(0,2).toString(),'PK');
 const pdf=await renderPdf(draft);assert.equal(pdf.subarray(0,4).toString(),'%PDF');assert.ok(pdf.length>1000);
});

test('★3・★4は公式の適合/不適合/対象外に合わせ、★1・★2は一部実施を残す',()=>{
 assert.deepEqual(statusesFor(3),['done','todo','na','unknown']);
 assert.deepEqual(statusesFor(4),['done','todo','na','unknown']);
 assert.deepEqual(statusesFor(2),['done','partial','todo','unknown']);
 assert.equal(statusLabel('todo',3),'まだ');assert.equal(statusLabel('todo',2),'できていない');assert.equal(statusLabel('na',3),'うちは関係ない');
 assert.ok(answerDetails.safeParse({texts:['規程'],frequency:'年1回',lastDate:'2026-04-15',reason:''}).success);
 assert.ok(!answerDetails.safeParse({lastDate:'4月15日'}).success);
 assert.ok(!answerDetails.safeParse({extra:'x'}).success);
});
test('書類の下書きには回答欄の中身を渡し、会社名は伏せる',()=>{
 const p=JSON.parse(generationPrompt({target:3,items:[{id:'a',level:3,title:'方針',description:'説明'}],answers:[{itemId:'a',status:'done',details:{texts:['会社A 情報セキュリティ基本方針'],lastDate:'2026-04-15'}}]},'policy','会社A',{contact:'',business:'',practices:''}));
 assert.equal(p.checklist[0].status,'できている');assert.equal(p.checklist[0].answer,'{{MILQA_COMPANY}} 情報セキュリティ基本方針');assert.equal(p.checklist[0].lastDate,'2026-04-15');
});
test('★3の81基準と★4で増える72基準すべてに公式の適合基準とやさしい説明があり、並び順も公式と同じ',()=>{
 const star3=master.criteria.filter(c=>c.level===3).map(c=>c.id);
 const star4=master.criteria.filter(c=>c.level===4).map(c=>c.id);
 assert.equal(star3.length,81);assert.equal(star4.length,72);
 for(const id of [...star3,...star4]){const g=guidanceFor(id);assert.ok(g.official&&g.official.conditions.length,id);}
 assert.deepEqual(plain.items.map(i=>i.id),[...star3,...star4]);
 for(const item of plain.items){const q=guidanceFor(item.id).official.questions.length;if(Array.isArray(item.answerExample))assert.equal(item.answerExample.length,q,item.id);else assert.ok(q<=1||item.answerExample,item.id);}
 for(const item of plain.items){assert.ok(star3.includes(item.id)||star4.includes(item.id),item.id);for(const k of ['question','why','answerLabel','answerExample','clause','hint'])assert.ok(item[k],item.id+k);}
 assert.deepEqual(splitNumbered('②役割を決めていること。'),{mark:'②',body:'役割を決めていること。'});
});
test('書類ごとの下書き：ひな形と公式の基準を渡し、関係する基準だけに絞る',()=>{
 assert.equal(new Set(papers.map(p=>p.kind)).size,papers.length);
 for(const p of papers){
  assert.ok(documentKinds.includes(p.kind),p.kind);
  assert.ok(p.headings.length>=3,p.key);
  if(p.kind!=='policy') assert.equal(documentNames[p.kind],p.name);
 }
 const items=[{id:'4-1-5-1',level:3,title:'初期パスワード',description:'説明'},{id:'1-2-1-1',level:3,title:'体制',description:'説明'}];
 const p=JSON.parse(generationPrompt({target:3,items,answers:[{itemId:'4-1-5-1',status:'done',details:{texts:['パスワード規程']}}]},'password','会社A',{contact:'',business:'',practices:''}));
 assert.equal(p.document,'パスワードのルール');
 assert.deepEqual(p.template.headings,papers.find(x=>x.kind==='password').headings);
 assert.equal(p.template.relatedCriteria.length,6);
 assert.ok(p.template.relatedCriteria[0].conditions.length>0);
 assert.ok(p.template.relatedCriteria[0].clauseExample.length>0);
 assert.deepEqual(p.checklist.map(c=>c.id),['4-1-5-1']);
 const general=JSON.parse(generationPrompt({target:3,items,answers:[]},'procedure','会社A',{contact:'',business:'',practices:''}));
 assert.equal(general.template,undefined);
 assert.equal(general.checklist.length,2);
});
test('書類の種類：アプリとDB（最新のマイグレーション）で同じ一覧',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261214110000_star4_document_kinds.sql',import.meta.url),'utf8');
 const check=/check \(kind in \(([^)]*)\)\)/.exec(sql)[1];
 const kinds=[...check.matchAll(/'([a-z]+)'/g)].map(m=>m[1]);
 assert.deepEqual([...kinds].sort(),[...documentKinds].sort());
 for(const p of papers)assert.ok(kinds.includes(p.kind),p.kind);
});
