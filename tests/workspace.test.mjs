import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {validateSection}=require('../.test-build/lib/preparation/workspace.js');
const {checkRegulation}=require('../.test-build/lib/preparation/regulations.js');
const item={id:'test-1',level:3,category:'体制',title:'役割と責任',description:'統括役員と担当部署の役割を明確に定めること。'};
test('workspace validates section-specific fields, rejects company injection, invalid dates and oversized collections',()=>{
 assert.deepEqual(validateSection('schedule',{entries:[{title:'点検',date:'2027-01-01',done:false}]}).entries.length,1);
 for(const value of [{entries:[{title:'x',date:'2027-02-30',done:false}]},{entries:[],companyId:'other'},{entries:Array(201).fill({title:'x',date:'2027-01-01',done:false})}])assert.throws(()=>validateSection('schedule',value));
 assert.throws(()=>validateSection('declaration',{checks:['3-0']}));
 assert.throws(()=>validateSection('questionnaire',{entries:[{question:' ',answer:''}]}));
});
test('regulation analysis pins the chosen provider, redacts company name and verifies literal quoted evidence',async()=>{
 const before={...process.env};const oldFetch=globalThis.fetch;
 Object.assign(process.env,{NODE_ENV:'development',MILQA_APP_ORIGIN:'http://127.0.0.1:3030',MILQA_AI_ENABLED:'1',MILQA_AI_MODEL:'gpt-6.2-sol',OPENAI_API_KEY:'sk-'+ 'x'.repeat(30)});delete process.env.K_SERVICE;
 let quote='統括役員は経営方針を定める。';let status='completed';
 globalThis.fetch=async(url,init)=>{assert.equal(url,'https://api.openai.com/v1/responses');const body=JSON.parse(init.body);assert.equal(body.model,'gpt-6.2-sol');assert.equal(body.store,false);assert.ok(!body.input.includes('秘密会社'));return new Response(JSON.stringify({status,output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({status:'partial',quote,reason:'担当部署の責任が明確ではありません。',suggestion:'担当部署の責任を明記する。'})}]}]}),{status:200});};
 try{const result=await checkRegulation('秘密会社：統括役員は経営方針を定める。',item,'秘密会社');assert.equal(result.status,'partial');assert.equal(result.itemId,item.id);quote='原文には存在しない引用';await assert.rejects(()=>checkRegulation('本文',item,'秘密会社'),/根拠/);status='incomplete';await assert.rejects(()=>checkRegulation('本文',item,''),/根拠/);}finally{globalThis.fetch=oldFetch;for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);}
});
