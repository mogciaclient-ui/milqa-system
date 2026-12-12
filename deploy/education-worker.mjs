import pg from 'pg';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function mailPayload(row,from,origin){
 if(!/^https:\/\/www\.milqa\.me$/.test(origin))throw Error('Invalid milqa origin');
 const address=from.match(/<([^>]+)>/)?.[1]||from;
 if(!/^[^\s@]+@milqa\.me$/i.test(address))throw Error('Unexpected sender domain');
 if(!/^[0-9a-f-]{36}$/.test(row.id)||!['quiz','phishing'].includes(row.kind)||/[\r\n]/.test(from)||!from.includes('@'))throw Error('Invalid delivery configuration');
 const link=`${origin}/education?${row.kind==='phishing'?'drill':'quiz'}=${row.id}`;
 return {from,to:[row.email],subject:row.subject,text:`${row.body}\n\n${link}`};
}
export async function sendDelivery(row,{key,from,origin,fetcher=fetch}){
 if(!/^re_[A-Za-z0-9_-]{10,}$/.test(key||''))throw Error('Resend is not configured');
 let response;
 try{response=await fetcher('https://api.resend.com/emails',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json','Idempotency-Key':`milqa-education/${row.id}`},body:JSON.stringify(mailPayload(row,from,origin)),signal:AbortSignal.timeout(20000)});}catch{return {provider:null,error:'retry_later'};}
 if(!response.ok)return {provider:null,error:response.status===429||response.status>=500?'retry_later':'provider_rejected'};
 try{const v=await response.json();if(typeof v.id!=='string'||v.id.length>200)throw Error();return {provider:v.id,error:null};}catch{return {provider:null,error:'delivery_confirmation_required'};}
}
export async function runWorker(env=process.env){
 if(env.MILQA_EDUCATION_DELIVERY_ENABLED!=='1')throw Error('Mail delivery is disabled');
 if(!env.MILQA_EDUCATION_DATABASE_URL||!/^re_[A-Za-z0-9_-]{10,}$/.test(env.RESEND_API_KEY||'')||!env.MILQA_EMAIL_FROM)throw Error('Mail configuration is incomplete');
 const connection=new URL(env.MILQA_EDUCATION_DATABASE_URL);
 if(connection.username!=='milqa_education_worker.sviwrwzhpoqhmuwopftd'||connection.hostname!=='aws-0-ap-northeast-1.pooler.supabase.com'||connection.pathname!=='/postgres'||connection.port!=='5432')throw Error('Unexpected worker database');
 connection.searchParams.delete('sslmode');

 const client=new pg.Client({connectionString:connection.href,ssl:{rejectUnauthorized:true,ca:readFileSync(new URL('./supabase-ca.crt',import.meta.url),'utf8')},connectionTimeoutMillis:15000});
 await client.connect();if((await client.query('select current_user as role')).rows[0].role!=='milqa_education_worker'){await client.end();throw Error('Unexpected database role');}let sent=0,failed=0;
 try{
  const rows=(await client.query('select milqa_education.claim_due() as deliveries')).rows[0].deliveries;
  for(const row of rows){if(!(await client.query('select milqa_education.delivery_ready($1::uuid) as ready',[row.id])).rows[0].ready)continue;const result=await sendDelivery(row,{key:env.RESEND_API_KEY,from:env.MILQA_EMAIL_FROM,origin:env.MILQA_APP_ORIGIN});await client.query('select milqa_education.delivery_result($1::uuid,$2::text,$3::text)',[row.id,result.provider,result.error]);if(result.provider)sent++;else failed++;await new Promise(r=>setTimeout(r,600));}
  console.log(JSON.stringify({event:'milqa.education_dispatch',sent,failed}));
  if(failed)throw Error('Some deliveries require retry or review');
 }finally{await client.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)runWorker().catch(()=>{console.error('milqa.education_dispatch_failed');process.exitCode=1;});
