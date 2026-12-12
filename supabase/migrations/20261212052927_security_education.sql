create schema milqa_education;
revoke all on schema milqa_education from public,anon,authenticated,service_role;
create table milqa_education.operators(member_id uuid primary key references milqa.members(id));
create table milqa_education.settings(
 company_id uuid primary key references milqa.companies(id), enabled boolean not null default false,
 automatic boolean not null default false, window_days integer not null default 14 check(window_days between 1 and 30),
 pass_percent integer not null default 80 check(pass_percent between 1 and 100), next_cycle_at timestamptz not null default now()+interval '3 months',
 updated_at timestamptz not null default now()
);
create table milqa_education.people(
 id uuid primary key default gen_random_uuid(), company_id uuid not null references milqa.companies(id),
 member_id uuid unique references milqa.members(id), name text not null check(length(name) between 1 and 120),
 email text not null check(length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 active boolean not null default true, consent boolean not null default false,
 created_at timestamptz not null default now(), unique(company_id,email), unique(company_id,id)
);
create table milqa_education.materials(
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('quiz','phishing')),
 category text not null check(length(category) between 1 and 80), title text not null check(length(title) between 1 and 200),
 body text not null check(length(body) between 1 and 4000), correct boolean,
 explanation text not null check(length(explanation) between 1 and 4000),
 source_url text not null check(source_url ~ '^https://[^[:space:]]+$' and length(source_url)<=2000),
 published boolean not null default false, created_at timestamptz not null default now(),
 created_by uuid references milqa.members(id), check((kind='quiz' and correct is not null) or (kind='phishing' and correct is null))
);
create table milqa_education.campaigns(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references milqa.companies(id),kind text not null check(kind in ('quiz','phishing')),
 title text not null check(length(title) between 1 and 200), pass_percent integer not null check(pass_percent between 1 and 100),
 created_by uuid references milqa.members(id), created_at timestamptz not null default now(), unique(company_id,id)
);
create table milqa_education.deliveries(
 id uuid primary key default gen_random_uuid(), company_id uuid not null references milqa.companies(id),
 person_id uuid not null,campaign_id uuid not null,material_id uuid references milqa_education.materials(id),
 subject text not null,body text not null,explanation text not null,
 scheduled_at timestamptz not null,status text not null default 'pending' check(status in ('pending','sending','sent','failed','uncertain','cancelled')),
 claimed_at timestamptz,first_attempt_at timestamptz,attempts integer not null default 0 check(attempts between 0 and 5),
 provider_id text,sent_at timestamptz,error_code text,
 foreign key(company_id,person_id) references milqa_education.people(company_id,id),
 foreign key(company_id,campaign_id) references milqa_education.campaigns(company_id,id),unique(campaign_id,person_id),unique(company_id,id)
);
create table milqa_education.incidents(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references milqa.companies(id),delivery_id uuid unique not null,person_id uuid not null,
 occurred_at timestamptz not null default now(),acknowledged_at timestamptz,acknowledged_by uuid references milqa.members(id),
 foreign key(company_id,delivery_id) references milqa_education.deliveries(company_id,id),foreign key(company_id,person_id) references milqa_education.people(company_id,id),
 check((acknowledged_at is null)=(acknowledged_by is null))
);
create table milqa_education.attempts(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references milqa.companies(id),delivery_id uuid not null,person_id uuid not null,
 number integer not null check(number between 1 and 100),questions jsonb not null check(jsonb_typeof(questions)='array' and jsonb_array_length(questions)=30),
 answers jsonb,score integer check(score between 0 and 30),passed boolean,started_at timestamptz not null default now(),submitted_at timestamptz,
 foreign key(company_id,delivery_id) references milqa_education.deliveries(company_id,id),foreign key(company_id,person_id) references milqa_education.people(company_id,id),
 unique(delivery_id,number),check((submitted_at is null)=(score is null)),check((score is null)=(passed is null))
);
create unique index one_open_attempt on milqa_education.attempts(delivery_id) where submitted_at is null;
create index deliveries_due on milqa_education.deliveries(scheduled_at) where status in ('pending','sending');
create index education_people_company on milqa_education.people(company_id);
create index education_incidents_pending on milqa_education.incidents(company_id,person_id) where acknowledged_at is null;
create index education_attempts_company on milqa_education.attempts(company_id,person_id,started_at desc);
-- No client can read answer keys, queue contents or change roles directly.
do $$declare t text;begin foreach t in array array['operators','settings','people','materials','campaigns','deliveries','incidents','attempts'] loop
 execute format('alter table milqa_education.%I enable row level security',t);
 execute format('alter table milqa_education.%I force row level security',t);
 execute format('revoke all on milqa_education.%I from public,anon,authenticated,service_role',t);
 end loop;end;$$;

create function milqa_education.context() returns jsonb language plpgsql security definer set search_path='' as $$
declare claims jsonb:=auth.jwt(); org jsonb; cid uuid; mid uuid; r text; pid uuid; manager boolean; operator boolean; blocked boolean;
begin
 if not milqa_private.request_valid() then raise insufficient_privilege;end if;
 if jsonb_array_length(claims#>'{milqa,organizations}')<>1 then raise insufficient_privilege;end if;
 org:=claims#>'{milqa,organizations,0}';
 select company_id into cid from milqa_private.company_identities where issuer=claims->>'iss' and client_id=claims#>>'{milqa,client_id}' and external_org_id=org->>'id';
 if cid is null then raise insufficient_privilege;end if;
 select id,role into mid,r from milqa.members where company_id=cid and external_issuer=claims->>'iss' and external_subject=claims->>'sub' and active;
 if mid is null then
  if claims->'email_verified' is distinct from 'true'::jsonb or org->>'role' not in ('editor','approver','viewer') then raise insufficient_privilege;end if;
  select id into pid from milqa_education.people where company_id=cid and active and consent and member_id is null and email=lower(claims->>'email') for update;
  if pid is null then raise insufficient_privilege;end if;
  insert into milqa.members(company_id,external_issuer,external_subject,display_name,role) values(cid,claims->>'iss',claims->>'sub',coalesce(claims->>'name','社員'),org->>'role') returning id,role into mid,r;
  update milqa_education.people set member_id=mid where id=pid and company_id=cid;
 end if;
 if not milqa_private.has_company_access(cid,array[r]) then raise insufficient_privilege;end if;
 select id into pid from milqa_education.people where company_id=cid and member_id=mid and active;
 -- Existing provider-approved staff can bind only their verified invited email.
 if pid is null and claims->'email_verified'='true'::jsonb then
  update milqa_education.people set member_id=mid where company_id=cid and email=lower(claims->>'email') and member_id is null and active and consent returning id into pid;
 end if;
 manager:=r='owner' and org->>'role'='owner';
 operator:=manager and exists(select 1 from milqa_education.operators where member_id=mid);
 blocked:=not manager and exists(select 1 from milqa_education.incidents where person_id=pid and company_id=cid and acknowledged_at is null);
 return jsonb_build_object('companyId',cid,'memberId',mid,'personId',pid,'manager',manager,'operator',operator,'blocked',blocked,'companyName',(select name from milqa.companies where id=cid));
end;$$;
revoke all on function milqa_education.context() from public,anon,authenticated,service_role;

create function milqa_education.schedule(p_company uuid,p_kind text,p_days integer,p_actor uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare campaign uuid; person record; material record; pass integer;
begin
 if p_kind not in ('phishing','quiz') or p_days not between 0 and 30 then raise invalid_parameter_value;end if;
 select pass_percent into pass from milqa_education.settings where company_id=p_company and enabled;
 if pass is null then raise insufficient_privilege;end if;
 if p_kind='quiz' and (select count(*) from milqa_education.materials where kind='quiz' and published)<30 then raise exception using errcode='22023',message='At least 30 published questions required';end if;
 if p_kind='phishing' and not exists(select 1 from milqa_education.materials where kind='phishing' and published) then raise invalid_parameter_value;end if;
 insert into milqa_education.campaigns(company_id,kind,title,pass_percent,created_by) values(p_company,p_kind,case when p_kind='quiz' then '定期セキュリティクイズ' else 'メール訓練' end,pass,p_actor) returning id into campaign;
 for person in select * from milqa_education.people where company_id=p_company and active and consent loop
  if p_kind='phishing' then select * into material from milqa_education.materials where kind='phishing' and published order by random() limit 1;end if;
  insert into milqa_education.deliveries(company_id,person_id,campaign_id,material_id,subject,body,explanation,scheduled_at)
  values(p_company,person.id,campaign,case when p_kind='phishing' then material.id else null end,case when p_kind='quiz' then 'milqa. セキュリティクイズのご案内' else material.title end,case when p_kind='quiz' then 'セキュリティクイズ（○×30問）を受験してください。回答後に解説を確認できます。' else material.body end,case when p_kind='quiz' then '' else material.explanation end,clock_timestamp()+random()*p_days*interval '1 day');
 end loop;
 if not exists(select 1 from milqa_education.deliveries where campaign_id=campaign) then raise invalid_parameter_value;end if;
 return campaign;
end;$$;
revoke all on function milqa_education.schedule(uuid,text,integer,uuid) from public,anon,authenticated,service_role;

create function public.milqa_education(p_action text,p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ctx jsonb:=milqa_education.context(); cid uuid:=(ctx->>'companyId')::uuid; mid uuid:=(ctx->>'memberId')::uuid; pid uuid:=(ctx->>'personId')::uuid;
 manager boolean:=(ctx->>'manager')::boolean;operator boolean:=(ctx->>'operator')::boolean;
 target uuid; delivery milqa_education.deliveries; attempt milqa_education.attempts; result jsonb; questions jsonb; correct_count integer; pass integer; n integer; person uuid; row jsonb;
begin
 if p_action='identity' then return ctx;end if;
 if p_action='read' then
 return ctx || jsonb_build_object(
 'settings',coalesce((select to_jsonb(s) from milqa_education.settings s where company_id=cid),'{}'::jsonb),
 'people',case when manager then coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from milqa_education.people p where company_id=cid),'[]'::jsonb) else '[]'::jsonb end,
 'deliveries',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'kind',c.kind,'title',c.title,'personId',d.person_id,'scheduledAt',d.scheduled_at,'status',d.status,'sentAt',d.sent_at,'error',d.error_code,'explanation',case when c.kind='phishing' and exists(select 1 from milqa_education.incidents i where i.delivery_id=d.id) then d.explanation else null end) order by d.scheduled_at desc) from milqa_education.deliveries d join milqa_education.campaigns c on c.id=d.campaign_id where d.company_id=cid and (manager or d.person_id=pid)),'[]'::jsonb),
 'incidents',coalesce((select jsonb_agg(to_jsonb(i) order by i.occurred_at desc) from milqa_education.incidents i where company_id=cid and (manager or person_id=pid)),'[]'::jsonb),
 'attempts',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'personId',a.person_id,'deliveryId',a.delivery_id,'number',a.number,'score',a.score,'passed',a.passed,'submittedAt',a.submitted_at,'questions',case when a.submitted_at is not null then a.questions else (select jsonb_agg(q-'correct'-'explanation'-'source_url') from jsonb_array_elements(a.questions)q) end,'answers',a.answers) order by a.started_at desc) from milqa_education.attempts a where company_id=cid and (manager or person_id=pid)),'[]'::jsonb),
 'materials',case when operator then coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from milqa_education.materials m),'[]'::jsonb) else '[]'::jsonb end,
 'companies',case when operator then coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'enabled',coalesce(s.enabled,false))) from milqa.companies c left join milqa_education.settings s on s.company_id=c.id),'[]'::jsonb) else '[]'::jsonb end);
 end if;
 if p_action='person' then
  if not manager then raise insufficient_privilege;end if;
  if coalesce(length(p_data->>'name'),0) not between 1 and 120 or coalesce(length(p_data->>'email'),0) not between 3 and 254 or p_data->'consent' is distinct from 'true'::jsonb then raise invalid_parameter_value;end if;
  if (select count(*) from milqa_education.people where company_id=cid)>=500 then raise program_limit_exceeded;end if;
  insert into milqa_education.people(company_id,name,email,consent) values(cid,p_data->>'name',lower(p_data->>'email'),true)
  on conflict(company_id,email) do update set name=excluded.name,active=true,consent=true;
 elsif p_action='person_disable' then
  if not manager then raise insufficient_privilege;end if;
  update milqa_education.people set active=false,consent=false where company_id=cid and id=(p_data->>'id')::uuid;
  if not found then raise insufficient_privilege;end if;
  update milqa_education.deliveries set status='cancelled' where company_id=cid and person_id=(p_data->>'id')::uuid and status='pending';
 elsif p_action='settings' then
  if not manager then raise insufficient_privilege;end if;
  update milqa_education.settings set automatic=(p_data->>'automatic')::boolean,window_days=(p_data->>'windowDays')::integer,pass_percent=(p_data->>'passPercent')::integer,updated_at=clock_timestamp(),next_cycle_at=case when not automatic and (p_data->>'automatic')::boolean then now() else next_cycle_at end where company_id=cid and enabled;
  if not found then raise insufficient_privilege;end if;
 elsif p_action='contract' then
  if not operator then raise insufficient_privilege;end if;
  target:=(p_data->>'companyId')::uuid;
  insert into milqa_education.settings(company_id,enabled) values(target,(p_data->>'enabled')::boolean) on conflict(company_id) do update set enabled=excluded.enabled,automatic=case when excluded.enabled then milqa_education.settings.automatic else false end,updated_at=now();
  if p_data->'enabled'='false'::jsonb then update milqa_education.deliveries set status='cancelled' where company_id=target and status='pending';end if;
 elsif p_action='material' then
  if not operator then raise insufficient_privilege;end if;
  insert into milqa_education.materials(kind,category,title,body,correct,explanation,source_url,created_by) values(p_data->>'kind',p_data->>'category',p_data->>'title',p_data->>'body',case when p_data->>'kind'='quiz' then (p_data->>'correct')::boolean else null end,p_data->>'explanation',p_data->>'sourceUrl',mid);
 elsif p_action='publish' then
  if not operator then raise insufficient_privilege;end if;
  update milqa_education.materials set published=(p_data->>'published')::boolean where id=(p_data->>'id')::uuid;
  if not found then raise no_data_found;end if;
 elsif p_action='campaign' then
  if not manager then raise insufficient_privilege;end if;
  perform pg_advisory_xact_lock(hashtextextended(cid::text,81));
  if exists(select 1 from milqa_education.campaigns where company_id=cid and created_at>now()-interval '10 minutes') then raise program_limit_exceeded;end if;
  perform milqa_education.schedule(cid,p_data->>'kind',(p_data->>'windowDays')::integer,mid);
 elsif p_action='drill' then
  target:=(p_data->>'id')::uuid;
  select d.* into delivery from milqa_education.deliveries d join milqa_education.campaigns c on c.id=d.campaign_id where d.id=target and d.company_id=cid and d.person_id=pid and d.status='sent' and c.kind='phishing';
  if delivery.id is null or delivery.sent_at<now()-interval '30 days' then raise insufficient_privilege;end if;
  insert into milqa_education.incidents(company_id,delivery_id,person_id) values(cid,target,pid) on conflict(delivery_id) do nothing;
 elsif p_action='acknowledge' then
  if not manager then raise insufficient_privilege;end if;
  update milqa_education.incidents i set acknowledged_at=clock_timestamp(),acknowledged_by=mid where i.company_id=cid and i.id=(p_data->>'id')::uuid and i.acknowledged_at is null and not exists(select 1 from milqa_education.people p where p.id=i.person_id and p.member_id=mid);
  if not found then raise insufficient_privilege;end if;
 elsif p_action='start' then
  if (ctx->>'blocked')::boolean or pid is null then raise insufficient_privilege;end if;
  target:=(p_data->>'id')::uuid;
  select d.* into delivery from milqa_education.deliveries d join milqa_education.campaigns c on c.id=d.campaign_id join milqa_education.people p on p.id=d.person_id where d.id=target and d.company_id=cid and d.person_id=pid and d.status='sent' and c.kind='quiz' and p.active and p.consent for update of d;
  if delivery.id is null then raise insufficient_privilege;end if;
  if exists(select 1 from milqa_education.attempts where delivery_id=target and passed) then raise invalid_parameter_value;end if;
  select * into attempt from milqa_education.attempts where delivery_id=target and submitted_at is null;
  if attempt.id is null then
   if exists(select 1 from milqa_education.attempts where delivery_id=target and submitted_at>now()-interval '10 minutes') then raise program_limit_exceeded;end if;
   -- Round-robin categories before random remainder keeps the 30 questions varied.
   select jsonb_agg(q order by random()) into questions from (select jsonb_build_object('id',id,'body',body,'category',category,'correct',correct,'explanation',explanation,'source_url',source_url)q from (select *,row_number()over(partition by category order by random())rn from milqa_education.materials where kind='quiz' and published)m order by rn,random() limit 30)t;
   if jsonb_array_length(questions)<>30 then raise invalid_parameter_value;end if;
   select coalesce(max(number),0)+1 into n from milqa_education.attempts where delivery_id=target;
   insert into milqa_education.attempts(company_id,delivery_id,person_id,number,questions) values(cid,target,pid,n,questions) returning * into attempt;
  end if;
 elsif p_action='submit' then
  if (ctx->>'blocked')::boolean or pid is null then raise insufficient_privilege;end if;
  select * into attempt from milqa_education.attempts where id=(p_data->>'id')::uuid and company_id=cid and person_id=pid for update;
  if attempt.id is null or attempt.submitted_at is not null then raise insufficient_privilege;end if;
  if jsonb_typeof(p_data->'answers')<>'array' or jsonb_array_length(p_data->'answers')<>30 or exists(select 1 from jsonb_array_elements(p_data->'answers')a where jsonb_typeof(a)<>'boolean') then raise invalid_parameter_value;end if;
  select count(*) into correct_count from jsonb_array_elements(attempt.questions) with ordinality q(value,n) join jsonb_array_elements(p_data->'answers') with ordinality a(value,n) using(n) where q.value->'correct'=a.value;
  select c.pass_percent into pass from milqa_education.campaigns c join milqa_education.deliveries d on d.campaign_id=c.id where d.id=attempt.delivery_id and d.company_id=cid;
  update milqa_education.attempts set answers=p_data->'answers',score=correct_count,passed=(correct_count*100>=30*pass),submitted_at=clock_timestamp() where id=attempt.id;
 else raise invalid_parameter_value;
 end if;
 return public.milqa_education('read');
end;$$;
revoke all on function public.milqa_education(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.milqa_education(text,jsonb) to authenticated;

-- Enforce the training restriction in the DB as well as the API and interface.
create or replace function milqa_preparation.company() returns uuid language plpgsql stable security definer set search_path='' as $$
declare ids uuid[];mid uuid;begin
 if not milqa_private.request_valid() then raise insufficient_privilege;end if;
 select array_agg(c.id) into ids from milqa.companies c where milqa_private.current_member(c.id) is not null and milqa_private.has_company_access(c.id,array['owner','editor']);
 if coalesce(cardinality(ids),0)<>1 then raise insufficient_privilege;end if;
 mid:=milqa_private.current_member(ids[1]);
 if not milqa_private.has_company_access(ids[1],array['owner']) and exists(select 1 from milqa_education.incidents i join milqa_education.people p on p.id=i.person_id where i.company_id=ids[1] and p.member_id=mid and i.acknowledged_at is null) then raise insufficient_privilege;end if;
 return ids[1];end;$$;

-- Read/write access for the scheduled worker is limited to these two functions.
create role milqa_education_worker nologin noinherit nobypassrls;
grant usage on schema milqa_education to milqa_education_worker;
create function milqa_education.claim_due() returns jsonb language plpgsql security definer set search_path='' as $$
declare s record;result jsonb;begin
 perform pg_advisory_xact_lock(487001,81);
 for s in select * from milqa_education.settings where enabled and automatic and next_cycle_at<=now() for update skip locked loop
  if exists(select 1 from milqa_education.people where company_id=s.company_id and active and consent) and (select count(*) from milqa_education.materials where kind='quiz' and published)>=30 and exists(select 1 from milqa_education.materials where kind='phishing' and published) then
   perform milqa_education.schedule(s.company_id,'quiz',s.window_days,null);perform milqa_education.schedule(s.company_id,'phishing',s.window_days,null);
   update milqa_education.settings set next_cycle_at=now()+interval '3 months' where company_id=s.company_id;
  end if;
 end loop;
 -- Never retry after the provider's 24-hour idempotency window has elapsed.
 update milqa_education.deliveries set status='uncertain',error_code='delivery_confirmation_required' where status='sending' and first_attempt_at<now()-interval '23 hours';
 with due as(select d.id from milqa_education.deliveries d join milqa_education.people p on p.id=d.person_id join milqa_education.settings s on s.company_id=d.company_id where s.enabled and p.active and p.consent and d.scheduled_at<=now() and (d.status='pending' or (d.status='sending' and d.claimed_at<now()-interval '20 minutes' and d.first_attempt_at>now()-interval '23 hours')) and d.attempts<5 order by d.scheduled_at limit 40 for update of d skip locked),updated as(update milqa_education.deliveries d set status='sending',claimed_at=now(),first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1 from due where d.id=due.id returning d.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'email',p.email,'name',p.name,'kind',c.kind,'subject',d.subject,'body',d.body)),'[]'::jsonb) into result from updated d join milqa_education.people p on p.id=d.person_id join milqa_education.campaigns c on c.id=d.campaign_id;
 return result;end;$$;
create function milqa_education.delivery_result(p_id uuid,p_provider text,p_error text) returns void language plpgsql security definer set search_path='' as $$begin
 if p_provider is not null and length(p_provider)>200 or p_error is not null and p_error not in ('provider_rejected','retry_later','delivery_confirmation_required') then raise invalid_parameter_value;end if;
 update milqa_education.deliveries set status=case when p_provider is not null then 'sent' when p_error='provider_rejected' then 'failed' when p_error='delivery_confirmation_required' then 'uncertain' else case when attempts>=5 then 'failed' else 'sending' end end,provider_id=p_provider,error_code=p_error,sent_at=case when p_provider is not null then now() else null end where id=p_id and status='sending';end;$$;
revoke all on function milqa_education.claim_due(),milqa_education.delivery_result(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function milqa_education.claim_due(),milqa_education.delivery_result(uuid,text,text) to milqa_education_worker;
notify pgrst,'reload schema';
