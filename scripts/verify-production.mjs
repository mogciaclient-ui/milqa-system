import assert from 'node:assert/strict';
const origin='https://www.milqa.me';
async function check(path,status,options={}){
 const response=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(20000),...options});
 assert.equal(response.status,status,path);
 console.log('PASS',path,status);
 return response;
}
const health=await check('/api/health',200);
assert.equal((await health.json()).version,'preparation-v2');
await check('/',200);
await check('/api/preparation',401);
await check('/api/documents',401,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:'{}'});
await check('/api/documents',403,{method:'POST',headers:{Origin:'https://other.example','Content-Type':'application/json'},body:'{}'});
for(const path of ['/api/cloud/application','/api/cloud/files','/api/cloud/staff','/api/cloud/backup','/workspace/staff'])await check(path,404);
if(process.env.MILQA_SUPABASE_PUBLISHABLE_KEY){
 for(const name of ['milqa_application_read','milqa_list_files','milqa_partner_public']){
  const response=await fetch('https://sviwrwzhpoqhmuwopftd.supabase.co/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:process.env.MILQA_SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
  assert.equal(response.status,404,name);
  console.log('PASS retired RPC',name);
 }
}
