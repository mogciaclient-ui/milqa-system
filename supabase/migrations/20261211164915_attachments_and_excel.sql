create or replace function milqa_preparation.workspace_valid(p_section text,p_data jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare entry jsonb;begin
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>1000000 then return false;end if;
 if p_section='declaration' then
  if p_data- 'checks'<>'{}' or jsonb_typeof(p_data->'checks') is distinct from 'array' or jsonb_array_length(p_data->'checks')>10 then return false;end if;
  for entry in select value from jsonb_array_elements(p_data->'checks') loop if jsonb_typeof(entry)<>'string' or (entry#>>'{}')!~'^[12]-[0-4]$' then return false;end if;end loop;return true;
 elsif p_section='regulations' then
  if p_data-array['text','results']<>'{}' or jsonb_typeof(p_data->'text') is distinct from 'string' or length(p_data->>'text')>20000 or jsonb_typeof(p_data->'results') is distinct from 'array' or jsonb_array_length(p_data->'results')>184 then return false;end if;
  for entry in select value from jsonb_array_elements(p_data->'results') loop
   if not(entry ?& array['itemId','status','quote','reason','suggestion']) or jsonb_typeof(entry)<>'object' or entry-array['itemId','status','quote','reason','suggestion']<>'{}' or jsonb_typeof(entry->'itemId') is distinct from 'string' or jsonb_typeof(entry->'status') is distinct from 'string' or length(entry->>'itemId') not between 1 and 60 or entry->>'status' not in ('covered','partial','missing') or jsonb_typeof(entry->'quote') is distinct from 'string' or jsonb_typeof(entry->'reason') is distinct from 'string' or jsonb_typeof(entry->'suggestion') is distinct from 'string' or length(entry->>'quote')>4000 or length(entry->>'reason') not between 1 and 3000 or length(entry->>'suggestion')>4000 then return false;end if;
  end loop;return true;
 elsif p_section not in ('evidence','schedule','training','questionnaire') then return false;end if;
 if p_section='questionnaire' and p_data ? 'workbook' then
  entry:=p_data->'workbook';
  if jsonb_typeof(entry)<>'object' or not(entry ?& array['fileId','sheet','questionColumn','answerColumn','startRow','endRow']) or entry-array['fileId','sheet','questionColumn','answerColumn','startRow','endRow']<>'{}' or jsonb_typeof(entry->'fileId') is distinct from 'string' or entry->>'fileId'!~'^[0-9a-fA-F-]{36}$' or jsonb_typeof(entry->'sheet') is distinct from 'string' or length(entry->>'sheet') not between 1 and 100 or entry->>'questionColumn'!~'^[A-Z]{1,3}$' or entry->>'answerColumn'!~'^[A-Z]{1,3}$' or jsonb_typeof(entry->'questionColumn') is distinct from 'string' or jsonb_typeof(entry->'answerColumn') is distinct from 'string' or jsonb_typeof(entry->'startRow') is distinct from 'number' or jsonb_typeof(entry->'endRow') is distinct from 'number' or (entry->>'startRow')::numeric<1 or (entry->>'endRow')::numeric>1048576 or (entry->>'endRow')::numeric<(entry->>'startRow')::numeric or (entry->>'endRow')::numeric-(entry->>'startRow')::numeric>=200 then return false;end if;
 end if;
 if (case when p_section='questionnaire' then p_data-array['entries','workbook'] else p_data-'entries' end)<>'{}' or jsonb_typeof(p_data->'entries') is distinct from 'array' or jsonb_array_length(p_data->'entries')>200 then return false;end if;
 for entry in select value from jsonb_array_elements(p_data->'entries') loop
  if jsonb_typeof(entry)<>'object' then return false;end if;
  if p_section='evidence' then
   if entry-array['name','item','date','fileId']<>'{}' or (entry ? 'fileId' and (jsonb_typeof(entry->'fileId') is distinct from 'string' or entry->>'fileId'!~'^[0-9a-fA-F-]{36}$')) or jsonb_typeof(entry->'name') is distinct from 'string' or length(btrim(entry->>'name')) not between 1 and 120 or jsonb_typeof(entry->'item') is distinct from 'string' or length(entry->>'item')>60 or jsonb_typeof(entry->'date') is distinct from 'string' then return false;end if;
   perform (entry->>'date')::timestamptz;
  elsif p_section='questionnaire' then
   if entry-array['question','answer','row','approved','basis']<>'{}' or (entry ? 'approved' and jsonb_typeof(entry->'approved') is distinct from 'boolean') or (entry ? 'row' and (jsonb_typeof(entry->'row') is distinct from 'number' or entry->>'row'!~'^[1-9][0-9]{0,6}$' or (entry->>'row')::integer>1048576)) or (entry ? 'basis' and (jsonb_typeof(entry->'basis') is distinct from 'array' or jsonb_array_length(entry->'basis')>20 or exists(select 1 from jsonb_array_elements(entry->'basis')b where jsonb_typeof(b)<>'string' or length(b#>>'{}') not between 1 and 60))) or jsonb_typeof(entry->'question') is distinct from 'string' or length(btrim(entry->>'question')) not between 1 and 2000 or jsonb_typeof(entry->'answer') is distinct from 'string' or length(entry->>'answer')>4000 then return false;end if;
  else
   if jsonb_typeof(entry->'title') is distinct from 'string' or length(btrim(entry->>'title')) not between 1 and 120 or jsonb_typeof(entry->'done') is distinct from 'boolean' then return false;end if;
   if p_section='schedule' then
    if entry-array['title','date','done']<>'{}' or jsonb_typeof(entry->'date') is distinct from 'string' or entry->>'date'!~'^\d{4}-\d{2}-\d{2}$' then return false;end if;perform (entry->>'date')::date;
   else
    if entry-array['title','person','done']<>'{}' or jsonb_typeof(entry->'person') is distinct from 'string' or length(btrim(entry->>'person')) not between 1 and 80 then return false;end if;
   end if;
  end if;
 end loop;return true;
exception when others then return false;end;$$;

create table milqa_preparation.workspace_files(
 id uuid primary key,
 company_id uuid not null references milqa.companies(id),
 kind text not null check(kind in ('evidence','questionnaire')),
 name text not null check(length(name) between 1 and 200 and name !~ '[[:cntrl:]/\\]'),
 mime text not null check(length(mime) between 1 and 120),
 bytes integer not null check(bytes between 1 and 10485760),
 status text not null default 'uploading' check(status in ('uploading','ready','deleting')),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '7 days',
 created_by uuid not null,
 foreign key(company_id,created_by) references milqa.members(company_id,id),
 check(expires_at=created_at+interval '7 days')
);
alter table milqa_preparation.workspace_files enable row level security;
alter table milqa_preparation.workspace_files force row level security;
revoke all on milqa_preparation.workspace_files from public,anon,authenticated,service_role;
grant select,insert,update,delete on milqa_preparation.workspace_files to authenticated;
create policy company_read on milqa_preparation.workspace_files for select to authenticated using(company_id=(select milqa_preparation.company()));
create policy company_insert on milqa_preparation.workspace_files for insert to authenticated with check(company_id=(select milqa_preparation.company()) and created_by=milqa_private.current_member(company_id));
create policy company_update on milqa_preparation.workspace_files for update to authenticated using(company_id=(select milqa_preparation.company())) with check(company_id=(select milqa_preparation.company()));
create policy company_delete on milqa_preparation.workspace_files for delete to authenticated using(company_id=(select milqa_preparation.company()));
create index workspace_files_company_time on milqa_preparation.workspace_files(company_id,created_at desc);
create index workspace_files_expiry on milqa_preparation.workspace_files(expires_at);
create function public.milqa_file_get(p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();result milqa_preparation.workspace_files;begin
 select * into result from milqa_preparation.workspace_files where company_id=company and id=p_id;
 if result.id is null then raise insufficient_privilege;end if;
 if result.expires_at<=clock_timestamp() then raise no_data_found;end if;
 return jsonb_build_object('id',result.id,'companyId',result.company_id,'kind',result.kind,'name',result.name,'mime',result.mime,'bytes',result.bytes,'status',result.status,'createdAt',result.created_at,'expiresAt',result.expires_at);
end;$$;
create function public.milqa_file_list() returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'name',name,'mime',mime,'bytes',bytes,'status',status,'createdAt',created_at,'expiresAt',expires_at) order by created_at desc) from milqa_preparation.workspace_files where company_id=company and status='ready' and expires_at>clock_timestamp()),'[]'::jsonb);
end;$$;
create function public.milqa_file_create(p_id uuid,p_kind text,p_name text,p_mime text,p_bytes integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 perform pg_advisory_xact_lock(hashtextextended(company::text,79));
 if (select count(*) from milqa_preparation.workspace_files where company_id=company and created_at>now()-interval '1 hour')>=30 or (select count(*) from milqa_preparation.workspace_files where company_id=company and expires_at>now())>=200 then raise program_limit_exceeded;end if;
 insert into milqa_preparation.workspace_files(id,company_id,kind,name,mime,bytes,created_by) values(p_id,company,p_kind,p_name,p_mime,p_bytes,milqa_private.current_member(company));return public.milqa_file_get(p_id);
end;$$;
create function public.milqa_file_ready(p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 update milqa_preparation.workspace_files set status='ready' where company_id=company and id=p_id and status='uploading' and expires_at>clock_timestamp();if not found then raise no_data_found;end if;return public.milqa_file_get(p_id);
end;$$;
create function public.milqa_file_delete(p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 update milqa_preparation.workspace_files set status='deleting' where company_id=company and id=p_id and expires_at>clock_timestamp();if not found then raise no_data_found;end if;return public.milqa_file_get(p_id);
end;$$;
create function public.milqa_file_forget(p_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 if not exists(select 1 from milqa_preparation.workspace_files where company_id=company and id=p_id and status='deleting') then raise insufficient_privilege;end if;
 update milqa_preparation.workspace_sections s set data=jsonb_set(s.data,'{entries}',coalesce((select jsonb_agg(case when e->>'fileId'=p_id::text then e-'fileId' else e end) from jsonb_array_elements(s.data->'entries')e),'[]'::jsonb)),revision=revision+1,updated_by=milqa_private.current_member(company),updated_at=clock_timestamp() where company_id=company and section='evidence' and exists(select 1 from jsonb_array_elements(s.data->'entries')e where e->>'fileId'=p_id::text);
 update milqa_preparation.workspace_sections set data=data-'workbook',revision=revision+1,updated_by=milqa_private.current_member(company),updated_at=clock_timestamp() where company_id=company and section='questionnaire' and data#>>'{workbook,fileId}'=p_id::text;
 delete from milqa_preparation.workspace_files where company_id=company and id=p_id;return public.milqa_workspace_read();
end;$$;
revoke all on function public.milqa_file_get(uuid),public.milqa_file_list(),public.milqa_file_create(uuid,text,text,text,integer),public.milqa_file_ready(uuid),public.milqa_file_delete(uuid),public.milqa_file_forget(uuid) from public,anon,authenticated,service_role;
grant execute on function public.milqa_file_get(uuid),public.milqa_file_list(),public.milqa_file_create(uuid,text,text,text,integer),public.milqa_file_ready(uuid),public.milqa_file_delete(uuid),public.milqa_file_forget(uuid) to authenticated;
select cron.schedule('milqa-workspace-file-expiry','*/15 * * * *',$job$
 update milqa_preparation.workspace_sections s set data=jsonb_set(s.data,'{entries}',coalesce((select jsonb_agg(case when exists(select 1 from milqa_preparation.workspace_files f where f.company_id=s.company_id and f.id::text=e->>'fileId' and f.expires_at<=clock_timestamp()) then e-'fileId' else e end) from jsonb_array_elements(s.data->'entries')e),'[]'::jsonb)),revision=revision+1,updated_at=clock_timestamp() where s.section='evidence' and exists(select 1 from jsonb_array_elements(s.data->'entries')e join milqa_preparation.workspace_files f on f.id::text=e->>'fileId' and f.company_id=s.company_id where f.expires_at<=clock_timestamp());
 update milqa_preparation.workspace_sections s set data=data-'workbook',revision=revision+1,updated_at=clock_timestamp() where section='questionnaire' and exists(select 1 from milqa_preparation.workspace_files f where f.company_id=s.company_id and f.id::text=s.data#>>'{workbook,fileId}' and f.expires_at<=clock_timestamp());
 delete from milqa_preparation.workspace_files where expires_at<=clock_timestamp();
$job$);
notify pgrst,'reload schema';
