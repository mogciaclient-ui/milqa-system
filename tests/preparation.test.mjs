import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { isAvailable,summarize,draftSchema } from '../.test-build/lib/preparation/model.js';
import { objectPrefix } from '../.test-build/lib/preparation/storage.js';
import { PreparationRepository } from '../.test-build/lib/preparation/repository.js';
import { generateDraft,generationPrompt,restoreDraftIdentity,renderWord,renderPdf } from '../.test-build/lib/preparation/documents.js';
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
 assert.deepEqual(summarize([{id:'a'},{id:'b'},{id:'c'}],[{itemId:'a',status:'done'},{itemId:'b',status:'unknown'},{itemId:'outside',status:'todo'}]),{done:1,partial:0,todo:0,unknown:1,unanswered:1});
});
test('company IDs cannot be supplied in preparation RPCs and user credentials are forwarded',async()=>{
 const requests=[];const repo=new PreparationRepository('own-session',{MILQA_CLOUD_ENABLED:'1',MILQA_SUPABASE_URL:'https://sviwrwzhpoqhmuwopftd.supabase.co',MILQA_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'},async(url,init)=>{assert.equal(new Headers(init.headers).get('authorization'),'Bearer own-session');assert.equal(init.redirect,'error');requests.push(JSON.parse(init.body));return Response.json({});});
 await repo.read();await repo.target(3,0);await repo.answer('item','partial',null);await repo.document(job);
 assert.deepEqual(requests,[{},{p_target:3,p_revision:0},{p_item:'item',p_status:'partial',p_expected:null},{p_id:job}]);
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
 const {writeFile}=await import('node:fs/promises');await writeFile('/private/tmp/milqa-v2-document.pdf',pdf);await writeFile('/private/tmp/milqa-v2-document.docx',word);
});
