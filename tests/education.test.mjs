import test from 'node:test';import assert from 'node:assert/strict';
import {educationInput,materialSchema} from '../.test-build/lib/education/model.js';
import {mailPayload,sendDelivery} from '../deploy/education-worker.mjs';
const id='11111111-1111-4111-8111-111111111111';
const row={id,email:'delivered@resend.dev',kind:'phishing',subject:'確認依頼',body:'確認用の案内'};
test('education inputs reject tenant/role injection and client supplied grades, and require all 30 answers',()=>{
 assert.equal(educationInput.parse({action:'person',data:{name:'社員',email:'person@example.invalid',consent:true}}).data.email,'person@example.invalid');
 for(const value of [{action:'person',data:{name:'社員',email:'a@example.invalid',consent:true,companyId:id}},{action:'person',data:{name:'社員',email:'a@example.invalid',consent:true,role:'owner'}},{action:'submit',data:{id,answers:Array(30).fill(true),score:100}},{action:'submit',data:{id,answers:Array(29).fill(true)}},{action:'submit',data:{id,answers:Array(30).fill(null)}},{action:'contract',data:{companyId:id,enabled:true,operator:true}}])assert.throws(()=>educationInput.parse(value));
 assert.equal(educationInput.parse({action:'draft',data:{id,answers:Array(30).fill(null)}}).action,'draft');
 assert.throws(()=>materialSchema.parse({kind:'phishing',category:'メール',title:'件名',body:'https://evil.example',correct:null,explanation:'解説',sourceUrl:'https://www.ipa.go.jp/'}));
});
test('training mails use same-origin authenticated links and stable provider idempotency keys',async()=>{
 const payload=mailPayload(row,'milqa. <notice@milqa.me>','https://www.milqa.me');assert.equal(payload.text,'確認用の案内\n\nhttps://www.milqa.me/education?drill='+id);
 assert.throws(()=>mailPayload(row,'milqa. <notice@milqa.me>','https://other.example'));
 const keys=[];const fetcher=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');assert.equal(options.redirect,'error');keys.push(options.headers['Idempotency-Key']);assert.ok(!options.body.includes('re_test'));return Response.json({id:'provider-message'});};
 for(let n=0;n<2;n++)assert.deepEqual(await sendDelivery(row,{key:'re_test_abcdefghijklmnop',from:'milqa. <notice@milqa.me>',origin:'https://www.milqa.me',fetcher}),{provider:'provider-message',error:null});assert.deepEqual(keys,[`milqa-education/${id}`,`milqa-education/${id}`]);
});
test('provider timeouts and rejections are explicit; ambiguous success never silently claims delivery',async()=>{
 const config={key:'re_test_abcdefghijklmnop',from:'milqa. <notice@milqa.me>',origin:'https://www.milqa.me'};
 assert.equal((await sendDelivery(row,{...config,fetcher:async()=>{throw Error();}})).error,'retry_later');
 assert.equal((await sendDelivery(row,{...config,fetcher:async()=>Response.json({},{status:429})})).error,'retry_later');
 assert.equal((await sendDelivery(row,{...config,fetcher:async()=>Response.json({},{status:403})})).error,'provider_rejected');
 assert.equal((await sendDelivery(row,{...config,fetcher:async()=>Response.json({})})).error,'delivery_confirmation_required');
 let called=false;await assert.rejects(()=>sendDelivery(row,{...config,key:'',fetcher:async()=>{called=true;}}));assert.equal(called,false);
});

test('AI education uses public sources only, keeps drafts unpersisted and rejects fabricated citations',async()=>{
 const {educationMaterials}=await import('../.test-build/lib/education/materials.js');
 const saved={...process.env},original=globalThis.fetch;Object.assign(process.env,{NODE_ENV:'development',MILQA_APP_ORIGIN:'http://127.0.0.1:3030',MILQA_AI_ENABLED:'1',MILQA_AI_MODEL:'gpt-6.2-sol',OPENAI_API_KEY:'sk-fixture_abcdefghijklmnopqrstuvwxyz'});delete process.env.K_SERVICE;
 const source='https://www.ipa.go.jp/security/guide/sme/';let citation=source;
 globalThis.fetch=async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');const body=JSON.parse(options.body);assert.equal(body.model,'gpt-6.2-sol');assert.equal(body.store,false);assert.equal(body.tool_choice,'required');assert.deepEqual(Object.keys(JSON.parse(body.input)).sort(),['date','topic']);assert.deepEqual(body.tools[0].filters.allowed_domains,['ipa.go.jp','jpcert.or.jp','npa.go.jp']);return Response.json({status:'completed',output:[{type:'web_search_call',action:{sources:[{url:source}]}},{type:'message',content:[{type:'output_text',text:JSON.stringify({materials:[{kind:'quiz',category:'メール',title:'不審な依頼',body:'不審な依頼は別の経路で確認する。',correct:true,explanation:'既知の連絡先で確認します。',sourceUrl:citation}]})}]}]});};
 try{assert.equal((await educationMaterials('不審なメール')).materials.length,1);citation='https://www.ipa.go.jp/unretrieved-page';await assert.rejects(()=>educationMaterials('不審なメール'),/出典/);citation='https://evil.example/';await assert.rejects(()=>educationMaterials('不審なメール'),/出典/);}finally{globalThis.fetch=original;for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved);}
});
