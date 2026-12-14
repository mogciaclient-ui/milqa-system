import {execFileSync} from 'node:child_process';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
const container='milqa-development';
const docker=(args,input)=>execFileSync('docker',args,{input,encoding:'utf8',stdio:['pipe','pipe','pipe']});
try { docker(['inspect',container]); docker(['start',container]); }
catch { docker(['run','--detach','--name',container,'--publish','127.0.0.1:55432:5432','--volume','milqa-development-data:/var/lib/postgresql/data','--env','POSTGRES_HOST_AUTH_METHOD=trust','--env','POSTGRES_DB=milqa_development','postgres:17']); }
for(let i=0;i<60;i++){try{docker(['exec',container,'pg_isready','-U','postgres']);break;}catch{await new Promise(r=>setTimeout(r,500));}}
const sql=query=>docker(['exec','-i',container,'psql','-U','postgres','-d','milqa_development','-v','ON_ERROR_STOP=1','-At'],query);
sql(`do $$begin if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated;create role anon;create role service_role;end if;end;$$;
create schema if not exists auth;
create or replace function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
grant usage on schema auth to authenticated,service_role;
create schema if not exists cron;
create table if not exists cron.job(jobid bigserial primary key,jobname text unique,schedule text,command text,active boolean default true);
create table if not exists cron.job_run_details(jobid bigint,end_time timestamptz);
create or replace function cron.schedule(text,text,text) returns bigint language sql as $$insert into cron.job(jobname,schedule,command) values($1,$2,$3) on conflict(jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid$$;
create table if not exists public.milqa_local_migrations(name text primary key);`);
for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')).sort()){
 if(sql(`select count(*) from public.milqa_local_migrations where name='${name}'`).trim()==='1')continue;
 let migration=readFileSync('supabase/migrations/'+name,'utf8');
 // Plain PostgreSQL has no pg_cron. Keep schedule definitions, but don't execute jobs or deliver mail locally.
 migration=migration.replace(/do \$extension\$ begin[\s\S]*?end \$extension\$;/g,'');
 sql(migration);sql(`insert into public.milqa_local_migrations values('${name}');`);
 console.log('Applied',name);
}
sql(`insert into milqa.companies(id,name) values('00000000-0000-4000-8000-000000000001','ローカル開発用') on conflict do nothing;
insert into milqa.members(company_id,external_issuer,external_subject,display_name,role) values('00000000-0000-4000-8000-000000000001','https://www.kagimo.app','milqa-local-developer','開発用ユーザー','owner') on conflict do nothing;
insert into milqa_private.company_identities(company_id,issuer,client_id,external_org_id) values('00000000-0000-4000-8000-000000000001','https://www.kagimo.app','milqa','00000000-0000-4000-8000-000000000001') on conflict do nothing;`);
let env=readFileSync('.env.local','utf8');
for(const [key,value] of Object.entries({MILQA_LOCAL_DEVELOPMENT:'1',MILQA_LOCAL_DATABASE_URL:'postgresql://postgres@127.0.0.1:55432/milqa_development'})){
 const line=`${key}="${value}"`;
 env=new RegExp('^'+key+'=.*$','m').test(env)?env.replace(new RegExp('^'+key+'=.*$','m'),line):env.trimEnd()+'\n'+line+'\n';
}
writeFileSync('.env.local',env,{mode:0o600});
console.log('Local database ready. Start milqa with npm run dev -- --port 3030. Production was not changed.');
