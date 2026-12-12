create table milqa_preparation.workspace_sections (
 company_id uuid not null references milqa.companies(id),
 section text not null check(section in ('evidence','schedule','training','questionnaire','declaration','regulations')),
 data jsonb not null check(jsonb_typeof(data)='object' and octet_length(data::text)<=1000000),
 revision integer not null default 1 check(revision>0),
 updated_by uuid not null,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz,
 primary key(company_id,section),
 foreign key(company_id,updated_by) references milqa.members(company_id,id),
 check((section='regulations' and expires_at=created_at+interval '7 days') or (section<>'regulations' and expires_at is null))
);
alter table milqa_preparation.workspace_sections enable row level security;
alter table milqa_preparation.workspace_sections force row level security;
revoke all on milqa_preparation.workspace_sections from public,anon,authenticated,service_role;
grant select,insert,update,delete on milqa_preparation.workspace_sections to authenticated;
create policy company_access on milqa_preparation.workspace_sections to authenticated
 using(company_id=(select milqa_preparation.company()))
 with check(company_id=(select milqa_preparation.company()) and updated_by=milqa_private.current_member(company_id));
create index workspace_sections_expiry on milqa_preparation.workspace_sections(expires_at) where expires_at is not null;

create function milqa_preparation.workspace_valid(p_section text,p_data jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare entry jsonb;begin
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>1000000 then return false;end if;
 if p_section='declaration' then
  if p_data- 'checks'<>'{}' or jsonb_typeof(p_data->'checks') is distinct from 'array' or jsonb_array_length(p_data->'checks')>10 then return false;end if;
  for entry in select value from jsonb_array_elements(p_data->'checks') loop if jsonb_typeof(entry)<>'string' or (entry#>>'{}')!~'^[12]-[0-4]$' then return false;end if;end loop;return true;
 elsif p_section='regulations' then
  if p_data-array['text','results']<>'{}' or jsonb_typeof(p_data->'text') is distinct from 'string' or length(p_data->>'text')>20000 or jsonb_typeof(p_data->'results') is distinct from 'array' or jsonb_array_length(p_data->'results')>184 then return false;end if;
  for entry in select value from jsonb_array_elements(p_data->'results') loop
   if not(entry ?& array['itemId','status','quote','reason','suggestion']) or jsonb_typeof(entry)<>'object' or entry-array['itemId','status','quote','reason','suggestion']<>'{}' or length(entry->>'itemId') not between 1 and 60 or entry->>'status' not in ('covered','partial','missing') or jsonb_typeof(entry->'quote') is distinct from 'string' or jsonb_typeof(entry->'reason') is distinct from 'string' or jsonb_typeof(entry->'suggestion') is distinct from 'string' or length(entry->>'quote')>4000 or length(entry->>'reason') not between 1 and 3000 or length(entry->>'suggestion')>4000 then return false;end if;
  end loop;return true;
 elsif p_section not in ('evidence','schedule','training','questionnaire') then return false;end if;
 if p_data-'entries'<>'{}' or jsonb_typeof(p_data->'entries') is distinct from 'array' or jsonb_array_length(p_data->'entries')>200 then return false;end if;
 for entry in select value from jsonb_array_elements(p_data->'entries') loop
  if jsonb_typeof(entry)<>'object' then return false;end if;
  if p_section='evidence' then
   if entry-array['name','item','date']<>'{}' or jsonb_typeof(entry->'name') is distinct from 'string' or length(btrim(entry->>'name')) not between 1 and 120 or jsonb_typeof(entry->'item') is distinct from 'string' or length(entry->>'item')>60 or jsonb_typeof(entry->'date') is distinct from 'string' then return false;end if;
   perform (entry->>'date')::timestamptz;
  elsif p_section='questionnaire' then
   if entry-array['question','answer']<>'{}' or jsonb_typeof(entry->'question') is distinct from 'string' or length(btrim(entry->>'question')) not between 1 and 2000 or jsonb_typeof(entry->'answer') is distinct from 'string' or length(entry->>'answer')>4000 then return false;end if;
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
revoke all on function milqa_preparation.workspace_valid(text,jsonb) from public,anon,service_role;
grant execute on function milqa_preparation.workspace_valid(text,jsonb) to authenticated;
alter table milqa_preparation.workspace_sections add constraint workspace_data_valid check(milqa_preparation.workspace_valid(section,data));
create function public.milqa_workspace_read() returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 return coalesce((select jsonb_object_agg(section,jsonb_build_object('data',data,'revision',revision,'expiresAt',expires_at)) from milqa_preparation.workspace_sections where company_id=company and (expires_at is null or expires_at>clock_timestamp())),'{}'::jsonb);
end;$$;
create function public.milqa_workspace_save(p_section text,p_data jsonb,p_revision integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();previous integer;stamp timestamptz:=clock_timestamp();begin
 if not milqa_preparation.workspace_valid(p_section,p_data) or p_revision is null or p_revision<0 then raise exception 'Invalid workspace data' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(company::text||p_section,73));
 delete from milqa_preparation.workspace_sections where company_id=company and section=p_section and expires_at<=clock_timestamp();
 select revision into previous from milqa_preparation.workspace_sections where company_id=company and section=p_section;
 if coalesce(previous,0)<>p_revision then raise serialization_failure;end if;
 insert into milqa_preparation.workspace_sections(company_id,section,data,updated_by,created_at,expires_at)
 values(company,p_section,p_data,milqa_private.current_member(company),stamp,case when p_section='regulations' then stamp+interval '7 days' else null end)
 on conflict(company_id,section) do update set data=excluded.data,revision=workspace_sections.revision+1,updated_by=excluded.updated_by,updated_at=clock_timestamp();
 return public.milqa_workspace_read();
end;$$;
create function public.milqa_workspace_delete(p_section text,p_revision integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare company uuid:=milqa_preparation.company();begin
 perform pg_advisory_xact_lock(hashtextextended(company::text||p_section,73));
 delete from milqa_preparation.workspace_sections where company_id=company and section=p_section and revision=p_revision;
 if not found then raise serialization_failure;end if;return public.milqa_workspace_read();
end;$$;
revoke all on function public.milqa_workspace_read(),public.milqa_workspace_save(text,jsonb,integer),public.milqa_workspace_delete(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.milqa_workspace_read(),public.milqa_workspace_save(text,jsonb,integer),public.milqa_workspace_delete(text,integer) to authenticated;
select cron.schedule('milqa-workspace-expiry','*/15 * * * *',$job$delete from milqa_preparation.workspace_sections where expires_at<=clock_timestamp();$job$);
notify pgrst,'reload schema';
