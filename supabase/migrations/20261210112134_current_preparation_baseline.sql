-- Current milqa preparation schema. Requires a Supabase database (auth.jwt and API roles).

-- Contains public checklist data and trusted-client configuration only; no company/user/answer data.

create schema milqa;

create schema milqa_private;

create schema milqa_preparation;

create table "milqa"."companies" (
  "id" uuid default gen_random_uuid() not null,
  "name" text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null
);

create table "milqa"."members" (
  "id" uuid default gen_random_uuid() not null,
  "company_id" uuid not null,
  "external_issuer" text not null,
  "external_subject" text not null,
  "display_name" text not null,
  "active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "role" text not null
);

create table "milqa_preparation"."answers" (
  "company_id" uuid not null,
  "assessment_id" uuid not null,
  "item_id" text not null,
  "status" text not null,
  "updated_by" uuid not null,
  "updated_at" timestamp with time zone default clock_timestamp() not null
);

create table "milqa_preparation"."assessments" (
  "id" uuid default gen_random_uuid() not null,
  "company_id" uuid not null,
  "target" smallint,
  "revision" integer default 0 not null
);

create table "milqa_preparation"."document_jobs" (
  "id" uuid not null,
  "company_id" uuid not null,
  "kind" text not null,
  "status" text default 'creating'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "expires_at" timestamp with time zone default (now() + '7 days'::interval) not null,
  "deleted_at" timestamp with time zone,
  "created_by" uuid not null
);

create table "milqa_preparation"."items" (
  "id" text not null,
  "version" text not null,
  "level" smallint not null,
  "category" text not null,
  "title" text not null,
  "description" text not null,
  "position" integer not null
);

create table "milqa_private"."company_identities" (
  "company_id" uuid not null,
  "issuer" text not null,
  "client_id" text not null,
  "external_org_id" text not null
);

create table "milqa_private"."oidc_clients" (
  "issuer" text not null,
  "client_id" text not null,
  "enabled" boolean default true not null
);

alter table "milqa"."companies" add constraint "companies_name_check" CHECK (((length(name) >= 1) AND (length(name) <= 120)));

alter table "milqa"."companies" add constraint "companies_pkey" PRIMARY KEY (id);

alter table "milqa"."members" add constraint "external_role_identity_required" CHECK (((role IS NULL) OR ((external_issuer = 'https://www.kagimo.app'::text) AND (external_subject IS NOT NULL) AND ((length(external_subject) >= 1) AND (length(external_subject) <= 128)))));

alter table "milqa"."members" add constraint "members_company_id_external_issuer_external_subject_key" UNIQUE (company_id, external_issuer, external_subject);

alter table "milqa"."members" add constraint "members_company_id_id_key" UNIQUE (company_id, id);

alter table "milqa"."members" add constraint "members_external_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'editor'::text, 'approver'::text, 'viewer'::text])));

alter table "milqa"."members" add constraint "members_external_single_company" UNIQUE (external_issuer, external_subject);

alter table "milqa"."members" add constraint "members_pkey" PRIMARY KEY (id);

alter table "milqa_preparation"."answers" add constraint "answers_pkey" PRIMARY KEY (company_id, item_id);

alter table "milqa_preparation"."answers" add constraint "answers_status_check" CHECK ((status = ANY (ARRAY['done'::text, 'partial'::text, 'todo'::text, 'unknown'::text])));

alter table "milqa_preparation"."assessments" add constraint "assessments_company_id_id_key" UNIQUE (company_id, id);

alter table "milqa_preparation"."assessments" add constraint "assessments_company_id_key" UNIQUE (company_id);

alter table "milqa_preparation"."assessments" add constraint "assessments_pkey" PRIMARY KEY (id);

alter table "milqa_preparation"."assessments" add constraint "assessments_target_check" CHECK (((target >= 1) AND (target <= 4)));

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_check" CHECK ((expires_at = (created_at + '7 days'::interval)));

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_company_id_id_key" UNIQUE (company_id, id);

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_kind_check" CHECK ((kind = ANY (ARRAY['policy'::text, 'procedure'::text, 'consultation'::text])));

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_pkey" PRIMARY KEY (id);

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_status_check" CHECK ((status = ANY (ARRAY['creating'::text, 'ready'::text, 'failed'::text, 'deleting'::text, 'deleted'::text])));

alter table "milqa_preparation"."items" add constraint "items_level_check" CHECK (((level >= 1) AND (level <= 4)));

alter table "milqa_preparation"."items" add constraint "items_pkey" PRIMARY KEY (id);

alter table "milqa_private"."company_identities" add constraint "company_identities_external_org_id_check" CHECK (((length(external_org_id) >= 1) AND (length(external_org_id) <= 128)));

alter table "milqa_private"."company_identities" add constraint "company_identities_issuer_client_id_external_org_id_key" UNIQUE (issuer, client_id, external_org_id);

alter table "milqa_private"."company_identities" add constraint "company_identities_pkey" PRIMARY KEY (company_id);

alter table "milqa_private"."oidc_clients" add constraint "oidc_clients_client_id_check" CHECK ((client_id = 'milqa'::text));

alter table "milqa_private"."oidc_clients" add constraint "oidc_clients_issuer_check" CHECK ((issuer = 'https://www.kagimo.app'::text));

alter table "milqa_private"."oidc_clients" add constraint "oidc_clients_pkey" PRIMARY KEY (issuer, client_id);

alter table "milqa"."members" add constraint "members_company_id_fkey" FOREIGN KEY (company_id) REFERENCES milqa.companies(id);

alter table "milqa_preparation"."answers" add constraint "answers_company_id_assessment_id_fkey" FOREIGN KEY (company_id, assessment_id) REFERENCES milqa_preparation.assessments(company_id, id);

alter table "milqa_preparation"."answers" add constraint "answers_company_id_updated_by_fkey" FOREIGN KEY (company_id, updated_by) REFERENCES milqa.members(company_id, id);

alter table "milqa_preparation"."answers" add constraint "answers_item_id_fkey" FOREIGN KEY (item_id) REFERENCES milqa_preparation.items(id);

alter table "milqa_preparation"."assessments" add constraint "assessments_company_id_fkey" FOREIGN KEY (company_id) REFERENCES milqa.companies(id);

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_company_id_created_by_fkey" FOREIGN KEY (company_id, created_by) REFERENCES milqa.members(company_id, id);

alter table "milqa_preparation"."document_jobs" add constraint "document_jobs_company_id_fkey" FOREIGN KEY (company_id) REFERENCES milqa.companies(id);

alter table "milqa_private"."company_identities" add constraint "company_identities_company_id_fkey" FOREIGN KEY (company_id) REFERENCES milqa.companies(id);

alter table "milqa_private"."company_identities" add constraint "company_identities_issuer_client_id_fkey" FOREIGN KEY (issuer, client_id) REFERENCES milqa_private.oidc_clients(issuer, client_id);

alter table "milqa"."companies" enable row level security;

CREATE INDEX members_external_active_idx ON milqa.members USING btree (external_issuer, external_subject, company_id) WHERE active;

alter table "milqa"."members" enable row level security;

alter table "milqa_preparation"."answers" enable row level security;

alter table "milqa_preparation"."assessments" enable row level security;

CREATE INDEX document_jobs_company_time ON milqa_preparation.document_jobs USING btree (company_id, created_at DESC);

alter table "milqa_preparation"."document_jobs" enable row level security;

alter table "milqa_preparation"."items" enable row level security;

alter table "milqa_private"."company_identities" enable row level security;

alter table "milqa_private"."oidc_clients" enable row level security;

CREATE OR REPLACE FUNCTION milqa_private.request_valid()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c jsonb:=auth.jwt(); a jsonb; client text; n numeric:=extract(epoch from now());
begin
 if c->>'role' is distinct from 'authenticated' or c->>'sub' is null then return false;end if;
 client:=c#>>'{milqa,client_id}';a:=c#>'{milqa,assurance}';
 return coalesce(c->>'iss'='https://www.kagimo.app'
  and exists(select 1 from milqa_private.oidc_clients t where t.issuer=c->>'iss' and t.client_id=client and t.enabled)
  and (c->'aud'=to_jsonb(client) or c->'aud' @> jsonb_build_array(client))
  and c#>'{milqa,version}'='1'::jsonb
  and jsonb_typeof(c->'exp')='number' and jsonb_typeof(c->'auth_time')='number'
  and jsonb_typeof(a->'auth_time')='number' and jsonb_typeof(c#>'{milqa,organizations}')='array'
  and length(c->>'sub') between 1 and 128
  and a->>'acr'='urn:kagimo:acr:webauthn-uv'
  and jsonb_typeof(a->'amr')='array' and a->'amr' @> '["webauthn","user_verification"]'::jsonb
  and (c->>'exp')::numeric>n and (c->>'auth_time')::numeric>n-3600 and (c->>'auth_time')::numeric<=n+30
  and (a->>'auth_time')::numeric=(c->>'auth_time')::numeric,false);
exception when others then return false;
end;$function$;

CREATE OR REPLACE FUNCTION milqa_private.has_company_access(target uuid, allowed text[])
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c jsonb:=auth.jwt();
begin
 if not milqa_private.request_valid() then return false;end if;
 return exists(select 1 from milqa.members m
  join milqa_private.company_identities b on b.company_id=m.company_id
  cross join lateral jsonb_array_elements(c#>'{milqa,organizations}') o
  where m.company_id=target and m.active and m.external_issuer=c->>'iss' and m.external_subject=c->>'sub'
  and m.role=any(allowed) and o->>'role'=any(allowed)
  and b.issuer=c->>'iss' and b.client_id=c#>>'{milqa,client_id}' and b.external_org_id=o->>'id');
exception when others then return false;
end;$function$;

CREATE OR REPLACE FUNCTION milqa_private.current_member(target uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result uuid;
begin
 if not milqa_private.has_company_access(target,array['owner','editor','approver','viewer']) then return null;end if;
 select id into result from milqa.members
 where company_id=target and active and external_issuer=auth.jwt()->>'iss' and external_subject=auth.jwt()->>'sub';
 return result;
end;$function$;

CREATE OR REPLACE FUNCTION milqa_private.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ begin NEW.updated_at=now(); return NEW; end; $function$;

CREATE OR REPLACE FUNCTION milqa_preparation.company()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare ids uuid[];
begin
 if not milqa_private.request_valid() then raise insufficient_privilege;end if;
 select array_agg(c.id) into ids from milqa.companies c where milqa_private.current_member(c.id) is not null and milqa_private.has_company_access(c.id,array['owner','editor']);
 if coalesce(cardinality(ids),0)<>1 then raise insufficient_privilege;end if;
 return ids[1];
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_document_finish(p_id uuid, p_success boolean)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();begin
 update milqa_preparation.document_jobs set status=case when p_success then 'ready' else 'failed' end where company_id=company and id=p_id and status in ('creating','ready') and expires_at>clock_timestamp();if not found then raise no_data_found;end if;
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_document_get(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();d milqa_preparation.document_jobs;begin
 select * into d from milqa_preparation.document_jobs where company_id=company and id=p_id;
 if d.id is null then raise insufficient_privilege;end if;
 if d.expires_at<=clock_timestamp() or d.status in ('deleting','deleted') then raise no_data_found;end if;
 return jsonb_build_object('id',d.id,'companyId',company,'kind',d.kind,'status',d.status,'createdAt',d.created_at,'expiresAt',d.expires_at,'deletedAt',d.deleted_at);
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_target(p_target smallint, p_revision integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();begin
 if p_target is null or p_target not between 1 and 4 then raise exception 'Invalid target' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(company::text,71));
 update milqa_preparation.assessments set target=p_target,revision=revision+1 where company_id=company and revision=p_revision;
 if not found then raise serialization_failure;end if;
 return public.milqa_prepare_read();
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_read()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();a milqa_preparation.assessments;
begin
 select * into a from milqa_preparation.assessments where company_id=company;
 if a.id is null then insert into milqa_preparation.assessments(company_id) values(company) on conflict do nothing;select * into a from milqa_preparation.assessments where company_id=company;end if;
 return jsonb_build_object('assessmentId',a.id,'target',a.target,'revision',a.revision,'canEdit',true,
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'level',level,'category',category,'title',title,'description',description) order by position) from milqa_preparation.items where (a.target in (1,2) and level=a.target) or (a.target in (3,4) and level between 3 and a.target)),'[]'::jsonb),
 'answers',coalesce((select jsonb_agg(jsonb_build_object('itemId',item_id,'status',status,'updatedAt',updated_at)) from milqa_preparation.answers where company_id=company),'[]'::jsonb),
 'documents',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'status',status,'createdAt',created_at,'expiresAt',expires_at,'deletedAt',deleted_at) order by created_at desc) from milqa_preparation.document_jobs where company_id=company and expires_at>clock_timestamp()),'[]'::jsonb));
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_answer(p_item text, p_status text, p_expected timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();a milqa_preparation.assessments;previous timestamptz;
begin
 perform pg_advisory_xact_lock(hashtextextended(company::text,71));
 select * into a from milqa_preparation.assessments where company_id=company;
 if not exists(select 1 from milqa_preparation.items where id=p_item and ((a.target in (1,2) and level=a.target) or (a.target in (3,4) and level between 3 and a.target))) then raise exception 'Invalid item' using errcode='22023';end if;
 if p_status is not null and p_status not in ('done','partial','todo','unknown') then raise exception 'Invalid answer' using errcode='22023';end if;
 select updated_at into previous from milqa_preparation.answers where company_id=company and item_id=p_item;
 if previous is distinct from p_expected then raise serialization_failure;end if;
 if p_status is null then delete from milqa_preparation.answers where company_id=company and item_id=p_item;
 else insert into milqa_preparation.answers(company_id,assessment_id,item_id,status,updated_by) values(company,a.id,p_item,p_status,milqa_private.current_member(company)) on conflict(company_id,item_id) do update set status=excluded.status,updated_by=excluded.updated_by,updated_at=clock_timestamp();end if;
 return public.milqa_prepare_read();
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_document_create(p_id uuid, p_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();begin
 if p_id is null or p_kind is null or p_kind not in ('policy','procedure','consultation') then raise exception 'Invalid document' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(company::text,71));
 if (select count(*) from milqa_preparation.document_jobs where company_id=company and created_at>now()-interval '1 hour')>=10 then raise program_limit_exceeded;end if;
 insert into milqa_preparation.document_jobs(id,company_id,kind,created_by) values(p_id,company,p_kind,milqa_private.current_member(company));
 return public.milqa_prepare_document_get(p_id);
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_document_delete(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();d milqa_preparation.document_jobs;begin
 update milqa_preparation.document_jobs set status='deleting' where company_id=company and id=p_id and status<>'deleted' returning * into d;
 if d.id is null then raise insufficient_privilege;end if;
 return jsonb_build_object('id',d.id,'companyId',company,'kind',d.kind,'status',d.status,'createdAt',d.created_at,'expiresAt',d.expires_at,'deletedAt',d.deleted_at);
end;$function$;

CREATE OR REPLACE FUNCTION public.milqa_prepare_document_deleted(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare company uuid:=milqa_preparation.company();begin
 update milqa_preparation.document_jobs set status='deleted',deleted_at=clock_timestamp() where company_id=company and id=p_id and status='deleting';if not found then raise insufficient_privilege;end if;
end;$function$;

CREATE TRIGGER touch_updated_at BEFORE UPDATE ON milqa.companies FOR EACH ROW EXECUTE FUNCTION milqa_private.touch_updated_at();

create policy "identity_guard" on "milqa"."companies" as RESTRICTIVE for ALL to "authenticated" using (( SELECT milqa_private.request_valid() AS request_valid)) with check (( SELECT milqa_private.request_valid() AS request_valid));

create policy "identity_guard" on "milqa"."members" as RESTRICTIVE for ALL to "authenticated" using (( SELECT milqa_private.request_valid() AS request_valid)) with check (( SELECT milqa_private.request_valid() AS request_valid));

create policy "company_access" on "milqa_preparation"."answers" as PERMISSIVE for ALL to "authenticated" using ((company_id = ( SELECT milqa_preparation.company() AS company))) with check (((company_id = ( SELECT milqa_preparation.company() AS company)) AND (updated_by = milqa_private.current_member(company_id))));

create policy "company_access" on "milqa_preparation"."assessments" as PERMISSIVE for ALL to "authenticated" using ((company_id = ( SELECT milqa_preparation.company() AS company))) with check ((company_id = ( SELECT milqa_preparation.company() AS company)));

create policy "company_read" on "milqa_preparation"."document_jobs" as PERMISSIVE for SELECT to "authenticated" using ((company_id = ( SELECT milqa_preparation.company() AS company)));

create policy "company_create" on "milqa_preparation"."document_jobs" as PERMISSIVE for INSERT to "authenticated" with check (((company_id = ( SELECT milqa_preparation.company() AS company)) AND (created_by = milqa_private.current_member(company_id))));

create policy "company_update" on "milqa_preparation"."document_jobs" as PERMISSIVE for UPDATE to "authenticated" using ((company_id = ( SELECT milqa_preparation.company() AS company))) with check ((company_id = ( SELECT milqa_preparation.company() AS company)));

create policy "authenticated_items" on "milqa_preparation"."items" as PERMISSIVE for SELECT to "authenticated" using (( SELECT milqa_private.request_valid() AS request_valid));

create policy "no_client_access" on "milqa_private"."company_identities" as RESTRICTIVE for ALL to "authenticated" using (false) with check (false);

create policy "no_client_access" on "milqa_private"."oidc_clients" as RESTRICTIVE for ALL to "authenticated" using (false) with check (false);

revoke all on schema milqa from public,anon,authenticated,service_role;

revoke all on all tables in schema milqa from public,anon,authenticated,service_role;

revoke all on schema milqa_private from public,anon,authenticated,service_role;

revoke all on all tables in schema milqa_private from public,anon,authenticated,service_role;

revoke all on schema milqa_preparation from public,anon,authenticated,service_role;

revoke all on all tables in schema milqa_preparation from public,anon,authenticated,service_role;

revoke all on function "milqa_private"."touch_updated_at"() from public,anon,authenticated,service_role;

revoke all on function "milqa_preparation"."company"() from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_document_finish"(p_id uuid, p_success boolean) from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_document_get"(p_id uuid) from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_target"(p_target smallint, p_revision integer) from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_read"() from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_answer"(p_item text, p_status text, p_expected timestamp with time zone) from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_document_create"(p_id uuid, p_kind text) from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_document_delete"(p_id uuid) from public,anon,authenticated,service_role;

revoke all on function "public"."milqa_prepare_document_deleted"(p_id uuid) from public,anon,authenticated,service_role;

revoke all on function "milqa_private"."request_valid"() from public,anon,authenticated,service_role;

revoke all on function "milqa_private"."current_member"(target uuid) from public,anon,authenticated,service_role;

revoke all on function "milqa_private"."has_company_access"(target uuid, allowed text[]) from public,anon,authenticated,service_role;

grant USAGE on schema milqa to service_role;

grant USAGE on schema milqa_preparation to authenticated;

grant USAGE on schema milqa_private to authenticated;

grant USAGE on schema milqa_private to service_role;

grant USAGE on schema milqa_private to anon;

grant INSERT on table milqa_private.oidc_clients to service_role;

grant SELECT on table milqa_private.oidc_clients to service_role;

grant UPDATE on table milqa_private.oidc_clients to service_role;

grant DELETE on table milqa_private.oidc_clients to service_role;

grant TRUNCATE on table milqa_private.oidc_clients to service_role;

grant REFERENCES on table milqa_private.oidc_clients to service_role;

grant TRIGGER on table milqa_private.oidc_clients to service_role;

grant MAINTAIN on table milqa_private.oidc_clients to service_role;

grant INSERT on table milqa_private.company_identities to service_role;

grant SELECT on table milqa_private.company_identities to service_role;

grant UPDATE on table milqa_private.company_identities to service_role;

grant DELETE on table milqa_private.company_identities to service_role;

grant TRUNCATE on table milqa_private.company_identities to service_role;

grant REFERENCES on table milqa_private.company_identities to service_role;

grant TRIGGER on table milqa_private.company_identities to service_role;

grant MAINTAIN on table milqa_private.company_identities to service_role;

grant INSERT on table milqa.companies to service_role;

grant SELECT on table milqa.companies to service_role;

grant UPDATE on table milqa.companies to service_role;

grant DELETE on table milqa.companies to service_role;

grant TRUNCATE on table milqa.companies to service_role;

grant REFERENCES on table milqa.companies to service_role;

grant TRIGGER on table milqa.companies to service_role;

grant MAINTAIN on table milqa.companies to service_role;

grant INSERT on table milqa.members to service_role;

grant SELECT on table milqa.members to service_role;

grant UPDATE on table milqa.members to service_role;

grant DELETE on table milqa.members to service_role;

grant TRUNCATE on table milqa.members to service_role;

grant REFERENCES on table milqa.members to service_role;

grant TRIGGER on table milqa.members to service_role;

grant MAINTAIN on table milqa.members to service_role;

grant SELECT on table milqa_preparation.items to authenticated;

grant INSERT on table milqa_preparation.assessments to authenticated;

grant SELECT on table milqa_preparation.assessments to authenticated;

grant UPDATE on table milqa_preparation.assessments to authenticated;

grant INSERT on table milqa_preparation.answers to authenticated;

grant SELECT on table milqa_preparation.answers to authenticated;

grant UPDATE on table milqa_preparation.answers to authenticated;

grant DELETE on table milqa_preparation.answers to authenticated;

grant SELECT on table milqa_preparation.document_jobs to authenticated;

grant INSERT (id) on table milqa_preparation.document_jobs to authenticated;

grant INSERT (company_id) on table milqa_preparation.document_jobs to authenticated;

grant INSERT (kind) on table milqa_preparation.document_jobs to authenticated;

grant UPDATE (status) on table milqa_preparation.document_jobs to authenticated;

grant UPDATE (deleted_at) on table milqa_preparation.document_jobs to authenticated;

grant INSERT (created_by) on table milqa_preparation.document_jobs to authenticated;

grant EXECUTE on function milqa_preparation.company() to authenticated;

grant EXECUTE on function public.milqa_prepare_document_finish(p_id uuid, p_success boolean) to authenticated;

grant EXECUTE on function public.milqa_prepare_document_finish(p_id uuid, p_success boolean) to service_role;

grant EXECUTE on function public.milqa_prepare_document_get(p_id uuid) to authenticated;

grant EXECUTE on function public.milqa_prepare_document_get(p_id uuid) to service_role;

grant EXECUTE on function public.milqa_prepare_target(p_target smallint, p_revision integer) to authenticated;

grant EXECUTE on function public.milqa_prepare_target(p_target smallint, p_revision integer) to service_role;

grant EXECUTE on function public.milqa_prepare_read() to authenticated;

grant EXECUTE on function public.milqa_prepare_read() to service_role;

grant EXECUTE on function public.milqa_prepare_answer(p_item text, p_status text, p_expected timestamp with time zone) to authenticated;

grant EXECUTE on function public.milqa_prepare_answer(p_item text, p_status text, p_expected timestamp with time zone) to service_role;

grant EXECUTE on function public.milqa_prepare_document_create(p_id uuid, p_kind text) to authenticated;

grant EXECUTE on function public.milqa_prepare_document_create(p_id uuid, p_kind text) to service_role;

grant EXECUTE on function public.milqa_prepare_document_delete(p_id uuid) to authenticated;

grant EXECUTE on function public.milqa_prepare_document_delete(p_id uuid) to service_role;

grant EXECUTE on function public.milqa_prepare_document_deleted(p_id uuid) to authenticated;

grant EXECUTE on function public.milqa_prepare_document_deleted(p_id uuid) to service_role;

grant EXECUTE on function milqa_private.request_valid() to authenticated;

grant EXECUTE on function milqa_private.current_member(target uuid) to authenticated;

grant EXECUTE on function milqa_private.has_company_access(target uuid, allowed text[]) to authenticated;

insert into milqa_preparation.items select * from jsonb_populate_recordset(null::milqa_preparation.items, $seed$[{"id":"rule-1","level":1,"title":"OSやソフトウェアを最新の状態にする","version":"SCS-400-v1.1-2026-10-29","category":"基本対策","position":0,"description":"OSやソフトウェアは常に最新の状態にしよう！"},{"id":"rule-2","level":1,"title":"ウイルス対策ソフトを導入する","version":"SCS-400-v1.1-2026-10-29","category":"基本対策","position":1,"description":"ウイルス対策ソフトを導入しよう！"},{"id":"rule-3","level":1,"title":"パスワードを強化する","version":"SCS-400-v1.1-2026-10-29","category":"基本対策","position":2,"description":"パスワードを強化しよう！"},{"id":"rule-4","level":1,"title":"共有設定を見直す","version":"SCS-400-v1.1-2026-10-29","category":"基本対策","position":3,"description":"共有設定を見直そう！"},{"id":"rule-5","level":1,"title":"バックアップを取る","version":"SCS-400-v1.1-2026-10-29","category":"基本対策","position":4,"description":"バックアップを取ろう！"},{"id":"rule-6","level":1,"title":"脅威や攻撃の手口を知る","version":"SCS-400-v1.1-2026-10-29","category":"基本対策","position":5,"description":"脅威や攻撃の手口を知ろう！"},{"id":"sa-1-1","level":2,"title":"アップデート","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":6,"description":"パソコンやスマートフォンなど情報機器のOSやソフトウェアは常に最新の状態にしていますか？"},{"id":"sa-1-2","level":2,"title":"ウイルス感染","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":7,"description":"パソコンやスマートフォンなどにはウイルス対策ソフトを導入し、ウイルス定義ファイル※1は最新の状態にしていますか？"},{"id":"sa-1-3","level":2,"title":"パスワード","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":8,"description":"パスワードは破られにくい「長く」「複雑な」パスワードを設定していますか？"},{"id":"sa-1-4","level":2,"title":"アクセス制御","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":9,"description":"データの共有設定を必要な人に限定していますか？"},{"id":"sa-1-5","level":2,"title":"バックアップ","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":10,"description":"故障や誤操作、ウイルス感染などによる重要情報※2の消失に備えて定期的にバックアップを取得していますか？"},{"id":"sa-1-6","level":2,"title":"情報共有","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":11,"description":"新たな脅威や攻撃の手口を知り対策を社内共有する仕組みはできていますか？"},{"id":"sa-2-7","level":2,"title":"電子メール受信","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":12,"description":"電子メールの添付ファイルや本文中のURLリンクを介したウイルス感染に気をつけていますか？"},{"id":"sa-2-8","level":2,"title":"電子メール送信","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":13,"description":"電子メールやFAXの宛先の送信ミスを防ぐ取り組みを実施していますか？"},{"id":"sa-2-9","level":2,"title":"添付重要情報の保護","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":14,"description":"重要情報の受け渡しは、暗号化など安全な手段で行っていますか？"},{"id":"sa-2-10","level":2,"title":"無線LAN","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":15,"description":"無線LANを安全に使うために適切な暗号化方式を設定するなどの対策をしていますか？"},{"id":"sa-2-11","level":2,"title":"インターネット","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":16,"description":"インターネットを介したウイルス感染やSNSへの書き込みなどのトラブルへの対策をしていますか？"},{"id":"sa-2-12","level":2,"title":"保管","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":17,"description":"紛失や盗難を防止するため、重要情報が記載された書類や電子媒体は机上に放置せず、書庫などに安全に保管していますか？"},{"id":"sa-2-13","level":2,"title":"盗難対策","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":18,"description":"重要情報が記載された書類や電子媒体を持ち出す時は、盗難や紛失の対策をしていますか？"},{"id":"sa-2-14","level":2,"title":"破棄","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":19,"description":"重要情報が記載された書類や重要なデータが保存された媒体を破棄する時は、復元できないようにしていますか？"},{"id":"sa-2-15","level":2,"title":"利用者限定","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":20,"description":"離席時にパソコン画面の覗き見や勝手な操作ができないようにしていますか？"},{"id":"sa-2-16","level":2,"title":"立ち入り監視","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":21,"description":"関係者以外の事務所への立ち入りを制限していますか？"},{"id":"sa-2-17","level":2,"title":"盗難防止","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":22,"description":"退社時にノートパソコンや備品を施錠保管するなど盗難防止対策をしていますか？"},{"id":"sa-3-18","level":2,"title":"ネットワーク監視","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":23,"description":"内部ネットワークを守るため、不正アクセス対策機能を設定していますか？"},{"id":"sa-3-19","level":2,"title":"ウェブサイト管理","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":24,"description":"ウェブサイトで公開すべきでない情報を公開していませんか？"},{"id":"sa-3-20","level":2,"title":"意識教育","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":25,"description":"従業員に情報セキュリティに関する教育や注意喚起を行っていますか？"},{"id":"sa-3-21","level":2,"title":"個人所有","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":26,"description":"個人所有の情報機器を業務で利用する場合のセキュリティ対策を明確にしていますか？"},{"id":"sa-3-22","level":2,"title":"取引先","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":27,"description":"重要情報の授受を伴う取引先との契約書には、秘密保持条項を規定していますか？"},{"id":"sa-3-23","level":2,"title":"外部サービス","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":28,"description":"クラウドサービスやウェブサイトの運用などで利用する外部サービスは、安全・信頼性を把握して選定していますか？"},{"id":"sa-3-24","level":2,"title":"事故対応","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":29,"description":"セキュリティ事故が発生した場合に備え、緊急時の体制整備や対応手順を作成するなど準備をしていますか？"},{"id":"sa-3-25","level":2,"title":"対策の明確化","version":"SCS-400-v1.1-2026-10-29","category":"自社診断","position":30,"description":"情報セキュリティ対策（上記1～24など）をルール化し、従業員に明示していますか？"},{"id":"1-1-1-1","level":4,"title":"社内ルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":31,"description":"・セキュリティに関連する以下の事項を把握した上で、社内ルールを定めること。\n- 自社に関連する法令(事業法、個人情報保護法等)\n- 所管省庁及び関係団体における基準\n- 取引先が提示する制限事項及び要求事項"},{"id":"1-1-1-2","level":4,"title":"社内ルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":32,"description":"・No.1-1-1-1で定める事項の改定及び変更の状況について、年１回以上の頻度で確認を行い、社内ルールの内容を点検すること。"},{"id":"1-1-1-3","level":4,"title":"社内ルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":33,"description":"・策定・見直した社内ルールを役員、従業員、派遣社員及び受入出向者へと周知すること。"},{"id":"1-2-1-1","level":3,"title":"セキュリティ推進活動部門","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":34,"description":"・セキュリティを統括する役員(例えば、CISOを設置する会社の場合は、当該CISO)及びセキュリティ担当部署の役割・責任を定めること。"},{"id":"1-2-1-2","level":3,"title":"セキュリティ推進活動部門","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":35,"description":"・平時のセキュリティ推進活動に必要な役員(例えば、CISOを設置する会社の場合は、当該CISO)及びセキュリティ担当部署の連絡先リストを定めること。"},{"id":"1-2-1-3","level":3,"title":"セキュリティ推進活動部門","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":36,"description":"・年1回以上の頻度でNo.1-2-1-1及びNo.1-2-1-2にて定めた平時の体制について点検すること。"},{"id":"1-2-1-4","level":4,"title":"セキュリティ推進活動部門","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":37,"description":"・セキュリティリスクは、経営に重大な影響を及ぼすことを前提として、その対応について、経営層が参加する情報セキュリティ委員会等の経営判断ができる体制を設置すること。"},{"id":"1-2-2-1","level":4,"title":"サイバー攻撃の監視・分析体制","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":38,"description":"・サイバー攻撃及び脆弱性に関する公開情報又は非公開情報を活用する体制を整備すること。"},{"id":"1-2-2-2","level":4,"title":"サイバー攻撃の監視・分析体制","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":39,"description":"・入手した情報又はログの相関分析等により、サイバー攻撃の予兆及びインシデントの発生の検知を可能とし、インシデントの防止及びインシデントが発生した場合の対応が導き出せる体制を整備すること。"},{"id":"1-2-3-1","level":3,"title":"守秘義務のルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":40,"description":"・役員、従業員、派遣社員及び受入出向者を対象に、自社の守秘義務のルールを定めること。"},{"id":"1-2-3-2","level":3,"title":"守秘義務のルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":41,"description":"・入社時又は社外要員の受入れ時に守秘義務のルールを説明すること。"},{"id":"1-2-3-3","level":4,"title":"守秘義務のルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":42,"description":"・自社の機密情報を取り扱う役員及び従業員に、守秘義務の誓約書を提出させること。(社外要員を除く。)\n"},{"id":"1-2-3-4","level":4,"title":"守秘義務のルール","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":43,"description":"・派遣社員及び受入出向者について、派遣元及び出向元の会社と業務開始前に守秘義務を締結すること。"},{"id":"1-3-1-1","level":3,"title":"セキュリティ対応方針の策定","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":44,"description":"・自社のセキュリティ対応方針を定めること。"},{"id":"1-3-1-2","level":3,"title":"セキュリティ対応方針の策定","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":45,"description":"・定常的に役員、従業員、派遣社員及び受入出向者が最新のセキュリティ対応方針を参照できるようにすること。"},{"id":"1-3-1-3","level":3,"title":"セキュリティ対応方針の策定","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":46,"description":"・セキュリティ対応方針の改正時に、当該改正内容を役員、従業員、派遣社員及び受入出向者に周知すること。"},{"id":"1-3-1-4","level":4,"title":"セキュリティ対応方針の策定","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":47,"description":"・年１回以上の頻度でセキュリティ対応方針の内容を点検すること。"},{"id":"1-4-1-1","level":4,"title":"セキュリティ対策推進計画","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":48,"description":"・セキュリティ担当部署は、年１回以上、セキュリティを統括する役員(例えば、CISOを設置する会社の場合は、当該CISO)に対して、以下にて求める対策の点検の結果を踏まえたセキュリティ対策の実態及び当該実態を踏まえて策定した今後の対策推進計画を報告し承認を得た上で、当該報告結果を社内部署と共有すること。\n[点検を求める対策(評価基準)]\nNo.1-1-1-2、1-2-1-3、1-3-1-4、2-1-1-2、3-1-1-4、3-1-1-7、3-1-2-4、3-1-4-2、3-1-4-4、3-1-4-6、3-1-5-3、3-2-1-5、4-1-7-2、4-1-9-3、4-2-1-5、4-2-2-3、5-1-2-2、6-1-1-4"},{"id":"1-4-1-2","level":4,"title":"セキュリティ対策推進計画","version":"SCS-400-v1.1-2026-10-29","category":"体制・ルール","position":49,"description":"・No.1-4-1-1における対策推進計画の報告に際し、役員からの改善に向けた指示があった場合、セキュリティ担当部署は、当該指示内容の記録、計画への反映及び不備の是正を実施すること。"},{"id":"2-1-1-1","level":3,"title":"取引先とのビジネス又はシステム上の関係","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":50,"description":"・自社以外の組織(顧客・子会社・関係会社・クラウドサービス提供者を含む取引先)が管理・提供し、自社の資産が接続しているシステムを把握するための仕組みを整備すること。"},{"id":"2-1-1-2","level":3,"title":"取引先とのビジネス又はシステム上の関係","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":51,"description":"・年1回以上の頻度でNo.2-1-1-1において把握した情報の内容を点検すること。"},{"id":"2-1-1-3","level":4,"title":"取引先とのビジネス又はシステム上の関係","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":52,"description":"・自社の機密情報を共有している子会社又は取引先について、以下の事項を把握するための仕組みを整備すること。\n- 会社ごとに取り交わす手段(受発注の手段、情報のやり取り等)\n- 取引に伴い授受・使用される情報資産及びその取扱い\n"},{"id":"2-1-2-1","level":3,"title":"機密情報の取扱い","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":53,"description":"・自社の機密情報を共有する子会社又は取引先との間で、業務開始前に機密情報の取扱いについて、以下の事項を取り決めること。\n- 機密情報の定義\n- 機密情報の利用制限、保管方法、複製可否及び第三者への提供可否\n- 機密情報の返還又は廃棄"},{"id":"2-1-3-1","level":4,"title":"取引先のセキュリティ対策状況","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":54,"description":"・以下に示す条件のいずれか若しくは複数に該当する子会社又は取引先を対象に、年1回以上の頻度で、以下の例を参考にセキュリティ対策状況を把握すること。 \n[対策状況把握の対象とする子会社又は取引先の条件]\n- 自社の重要な機密情報を提供・共有する\n- 自社の事業継続にとって重要な位置づけを持つ\n- 当該取引先の環境から発注者の内部システムへのアクセスが可能\n[対策状況の把握方法(例)]\n- 本制度が定める★の取得状況について取引先から回答を受領する、又は本制度の運用主体が管理するWebサイト等で確認する\n- 取引先に訪問し点検を実施する\n- セキュリティ対策チェックシートを作成して回答を受領する"},{"id":"2-1-4-1","level":3,"title":"セキュリティインシデント発生時の役割・責任","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":55,"description":"・自社の機密情報を共有する子会社又は取引先との間で、セキュリティインシデント発生時の自社と子会社又は取引先の役割及び責任を定めること。"},{"id":"2-1-5-1","level":4,"title":"機密情報の回収・破棄","version":"SCS-400-v1.1-2026-10-29","category":"取引先","position":56,"description":"・自社の機密情報を共有する子会社又は取引先から、契約終了時に機密情報及びアクセス権が回収又は破棄されていることについて確認する手順(例：回収物一覧のチェックシートの作成)を整備すること。"},{"id":"3-1-1-1","level":3,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":57,"description":"・パソコン及びシンクライアントの製造元、OS及び台数を把握するための仕組みを整備すること。"},{"id":"3-1-1-2","level":3,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":58,"description":"・サーバ、仮想サーバ及びハイパーバイザの製造元、OS及び台数を把握するための仕組みを整備すること。"},{"id":"3-1-1-3","level":3,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":59,"description":"・情報機器、OS及びソフトウェアについて、導入、設置、ネットワーク接続及びセキュリティパッチ適用のルールを含む管理ルールを定めること。"},{"id":"3-1-1-4","level":3,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":60,"description":"・年1回以上の頻度でNo.3-1-1-3で定めた管理ルールの遵守状況について点検すること。"},{"id":"3-1-1-5","level":4,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":61,"description":"・スマートデバイスの製造元、OS及び台数を把握するための仕組みを整備すること。"},{"id":"3-1-1-6","level":4,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":62,"description":"・重要なシステムを構成する情報機器について、設定情報を把握するための仕組みを整備すること。"},{"id":"3-1-1-7","level":4,"title":"情報機器、OS及びソフトウェアに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":63,"description":"・年1回以上の頻度でNo.3-1-1-1、No.3-1-1-2、No.3-1-1-5及びNo.3-1-1-6で把握した情報の内容について、点検すること。"},{"id":"3-1-2-1","level":3,"title":"ネットワークに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":64,"description":"・ネットワークを把握するための仕組みを整備すること。その際、把握すべき情報の中に各ネットワークの所在地及び用途に関する情報を含めること。"},{"id":"3-1-2-2","level":3,"title":"ネットワークに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":65,"description":"・ネットワーク機器を把握するための仕組みを整備すること。その際、把握すべき情報の中に各機器の製造元、モデル及び保守事業者に関する情報を含めること。"},{"id":"3-1-2-3","level":4,"title":"ネットワークに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":66,"description":"・ネットワークを対象として、ネットワーク図を作成すること。"},{"id":"3-1-2-4","level":4,"title":"ネットワークに関する情報の把握","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":67,"description":"・年1回以上の頻度でNo.3-1-2-3で作成したネットワーク図の記載内容について点検すること。"},{"id":"3-1-3-1","level":3,"title":"外部情報サービスの管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":68,"description":"外部情報サービスを利用する際のセキュリティ要件を定めたうえで、外部情報サービスの利用時に当該要件を満たしているかサービス内容を確認すること。"},{"id":"3-1-3-2","level":3,"title":"外部情報サービスの管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":69,"description":"・外部情報サービスの提供事業者と機密情報の取扱いについて合意を取り交わすこと。"},{"id":"3-1-4-1","level":3,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":70,"description":"・自社の保有する情報を対象に、以下の内容を含む管理ルールを定めること。\n- 機密の特定\n- 機密区分のレベル判定及び表示\n- 区分に応じた取扱方法\n- 取扱エリアの区分及び制限"},{"id":"3-1-4-2","level":3,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":71,"description":"・年1回以上の頻度でNo.3-1-4-1で定めた管理ルールの内容について点検すること。"},{"id":"3-1-4-3","level":3,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":72,"description":"・重要な機密情報並びに当該情報ごとの管理者名、部署名、保管場所、保管期限、開示先及び管理者の連絡先を把握するための仕組みを整備すること。"},{"id":"3-1-4-4","level":4,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":73,"description":"・年1回以上の頻度でNo.3-1-4-3で把握した項目の内容について点検すること。"},{"id":"3-1-4-5","level":4,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":74,"description":"・退職時及び任期満了時には機密情報及び情報機器を回収すること。\n- 回収物には、情報(印刷物及び記憶媒体)、パソコン、スマートデバイス及びアクセス権(ID及び鍵)を含めること。\n- 回収漏れが起こらない手順(例：回収物一覧のチェックシートの作成)を整備すること。"},{"id":"3-1-4-6","level":4,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":75,"description":"・年1回以上の頻度でNo.3-1-4-5で求める機密情報及び情報機器の回収の状況について点検すること。"},{"id":"3-1-4-7","level":4,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":76,"description":"・サーバ、会社支給のパソコン、スマートデバイス及び外部記憶媒体の廃棄時(リース終了時を含む。)はデータを復元できないよう抹消処理を行うこと。\n※ディスクのフォーマットは、データを復旧される可能性があるため不十分"},{"id":"3-1-4-8","level":4,"title":"機密区分に応じた情報の管理","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":77,"description":"・サーバ、会社支給のパソコン、スマートデバイス及び外部記憶媒体の記憶領域を抹消処理した記録を保管すること。"},{"id":"3-1-5-1","level":4,"title":"リモートワークにおけるルール","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":78,"description":"・リモートワークを実施する場合は、リモートワークで使用する情報機器及び機密情報の条件について、以下の事項に関するルールを定めること。\n- リモートワークで使用許可する情報機器及び当該許可の申請・承認の方法\n- 個人所有機器にダウンロード可能なファイルの機密区分及び種類"},{"id":"3-1-5-2","level":4,"title":"リモートワークにおけるルール","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":79,"description":"・No.3-1-5-1で定めたルールをリモートワークを行う全ての役員、従業員、派遣社員及び受入出向者に対して周知すること。"},{"id":"3-1-5-3","level":4,"title":"リモートワークにおけるルール","version":"SCS-400-v1.1-2026-10-29","category":"機器・情報の管理","position":80,"description":"・年1回以上の頻度でNo.3-1-5-1で定めたルールの内容及び遵守状況について点検すること。"},{"id":"3-2-1-1","level":4,"title":"脆弱性の管理体制","version":"SCS-400-v1.1-2026-10-29","category":"脆弱性","position":81,"description":"・脆弱性情報/脅威情報の収集から対応まで担当部署の役割・責任を定めること。"},{"id":"3-2-1-2","level":4,"title":"脆弱性の管理体制","version":"SCS-400-v1.1-2026-10-29","category":"脆弱性","position":82,"description":"・脆弱性情報/脅威情報を収集する情報源、ツール及び頻度を定めること。"},{"id":"3-2-1-3","level":4,"title":"脆弱性の管理体制","version":"SCS-400-v1.1-2026-10-29","category":"脆弱性","position":83,"description":"・収集した脆弱性情報/脅威情報の対応要否判断基準・対応手順を定めること。"},{"id":"3-2-1-4","level":4,"title":"脆弱性の管理体制","version":"SCS-400-v1.1-2026-10-29","category":"脆弱性","position":84,"description":"・管理対象の情報機器における脆弱性の残存状況を把握するための仕組みを整備すること。"},{"id":"3-2-1-5","level":4,"title":"脆弱性の管理体制","version":"SCS-400-v1.1-2026-10-29","category":"脆弱性","position":85,"description":"・収集した脆弱性情報/脅威情報に対する対応履歴を記録し、対応漏れがないかどうかについて月次で点検すること。"},{"id":"4-1-1-1","level":3,"title":"ユーザIDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":86,"description":"・自社の役員、従業員、派遣社員及び受入出向者に対するユーザIDの付与・変更・削除は申請・承認制にすること。"},{"id":"4-1-1-2","level":3,"title":"ユーザIDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":87,"description":"・ユーザIDの共有について、以下のいずれかを適用すること。\n- ユーザIDを共有しない。\n- やむを得ず共有IDが必要な場合(例えば、システムの仕様により、使用人数分のユーザIDを発行することができない場合)は、共有IDを利用したユーザを特定できるようにする。"},{"id":"4-1-1-3","level":3,"title":"ユーザIDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":88,"description":"・ユーザIDが不要になった場合(例えば、ユーザが組織を退職した場合又はユーザIDが一定期間使用されなかった場合)、速やかにユーザIDを削除又は無効化すること。"},{"id":"4-1-1-4","level":3,"title":"ユーザIDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":89,"description":"ユーザIDに付与したアクセス権が不要になった場合(例えば、ユーザの業務上の役割が変わった場合)は、当該権限を速やかに削除又は無効化すること。"},{"id":"4-1-2-1","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":90,"description":"・すべてのサーバ及びネットワーク機器について、システム管理者及び責任者を定めること。"},{"id":"4-1-2-2","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":91,"description":"・管理者権限を付与する役員、従業員、派遣社員及び受入出向者を限定したうえで、管理者IDについて以下のいずれかを適用すること。\n- 管理者IDを共有しない。\n- やむを得ず管理者IDの共有が必要な場合(例えば、システムの仕様により、使用人数分のIDを発行することができない場合)は、共有の管理者IDを利用したユーザを特定できるようにすること。"},{"id":"4-1-2-3","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":92,"description":"・各管理者IDに対して当該IDの用途に応じた必要最低限の権限のみを付与すること。"},{"id":"4-1-2-4","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":93,"description":"・開発環境を利用する役員、従業員、派遣社員及び受入出向者が本番環境において、開発環境における管理者権限で操作できないようにすること。"},{"id":"4-1-2-5","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":94,"description":"・組織内でどの役員、従業員、派遣社員及び受入出向者が管理者IDを持っているかを把握するための仕組みを整備すること。"},{"id":"4-1-2-6","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":95,"description":"・管理者IDが不要になった場合(例えば、管理者が組織を退職した場合及び管理者IDが一定期間使用されなかった場合)、速やかに管理者IDを削除又は無効化すること。"},{"id":"4-1-2-7","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":96,"description":"・管理者IDの付与・変更・削除は申請・承認制にすること。"},{"id":"4-1-2-8","level":3,"title":"管理者IDの管理手続","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":97,"description":"・管理者IDの付与・変更・削除並びにサーバ及びネットワーク機器の設定内容の変更を行う権限を業務上必要な役員、従業員、派遣社員及び受入出向者に限定すること。"},{"id":"4-1-3-1","level":3,"title":"認証の強度・実装方法の決定","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":98,"description":"・すべてのユーザID及び管理者IDについて、システム及び情報機器へのアクセスを許可する前に、ユーザIDごとに設定されている認証情報(パスワード等)でユーザを認証すること。"},{"id":"4-1-3-2","level":3,"title":"認証の強度・実装方法の決定","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":99,"description":"・重要な機密情報を取り扱うクラウドサービスにおいて、ユーザ及び管理者がサービスにアクセスする場合は、常にNo.4-1-3-3で示す認証要素を利用した多要素認証を使用すること。"},{"id":"4-1-3-3","level":3,"title":"認証の強度・実装方法の決定","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":100,"description":"・多要素認証の使用に当たっては、以下のいずれかの要素から2種類以上を選択し、利用すること。\n- 知識情報(例：ID・パスワード)\n- 所有情報(例：ワンタイムパスワード※又は証明書)\n- 生体情報(例：指紋、顔、虹彩又は静脈)\n- その他の情報(例：IPアドレス)\n\n※利用者のメールアドレス、電話番号等に対してワンタイムパスワードを送信して利用者に入力させる方法及びスマートフォンへの認証要求を利用した認証方式を含む。"},{"id":"4-1-3-4","level":3,"title":"認証の強度・実装方法の決定","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":101,"description":"・多要素認証の知識情報として用いるパスワードは、8文字以上とすること。"},{"id":"4-1-3-5","level":4,"title":"認証の強度・実装方法の決定","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":102,"description":"・重要な機密情報を取り扱うシステムにおいて、No.4-1-3-2で対象としているクラウドサービスへのアクセスに加えて、以下に示す場合は、常にNo.4-1-3-3で示す認証要素を使用した多要素認証を使用すること。\n- インターネットを経由して社内環境へ接続する場合\n- 管理者がインターネット経由でシステムにアクセスする場合\n- ユーザがインターネット経由で重要な機密情報を取り扱うシステムにアクセスする場合"},{"id":"4-1-4-1","level":3,"title":"アカウントロック制御","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":103,"description":"・パソコンへのログオン及びスマートデバイスのロック解除にあたって、以下のいずれかを適用すること。\n- 試行回数を調整し、試行が失敗するたびに試行間隔が長くなるようにする。\n- 試行が少なくとも10回以上失敗すると端末をロックする。\n- 上記で示す要件のいずれも設定することができない場合、No.4-1-5で求められるよりも強度の高いパスワードを用いる等の代替策を用いること。"},{"id":"4-1-4-2","level":3,"title":"アカウントロック制御","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":104,"description":"・パソコンへのログオン及びスマートデバイスのロック解除を行う場合、最低でも6文字以上のパスワード又はPINを利用すること。"},{"id":"4-1-5-1","level":3,"title":"パスワード設定ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":105,"description":"・パソコン、サーバ、スマートデバイス及びクラウドサービスの利用者又は管理者は、それらにおけるデフォルトパスワードを変更するよう社内ルールを定めること。"},{"id":"4-1-5-2","level":3,"title":"パスワード設定ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":106,"description":"・ユーザ認証にパスワードを利用する場合、推測されやすい単語の設定を禁止するよう社内ルールを定めること。"},{"id":"4-1-5-3","level":3,"title":"パスワード設定ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":107,"description":"・ユーザ認証にパスワードを利用する場合、以下のいずれかの保護対策を講じるよう社内ルールを定めること。\n- No.4-1-3-3で示す認証要素を利用した多要素認証を使用するか、又は試行が少なくとも10回失敗した場合にアカウントロックするように制限したうえで、パスワードの長さを8文字以上とする。\n- 上記のとおり多要素認証又は試行回数の制限を実施できない場合、パスワードの長さは、英大文字小文字、数字を含めた10文字以上とする。"},{"id":"4-1-5-4","level":3,"title":"パスワード設定ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":108,"description":"・ユーザ認証にパスワードを利用する場合、情報機器及びサービス間でのパスワードを使い回さないよう社内ルールを定めること。"},{"id":"4-1-5-5","level":3,"title":"パスワード設定ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":109,"description":"No.4-1-5-1からNo.4-1-5-4までで定めたパスワード設定に関するルールについて、役員、従業員、派遣社員及び受入出向者を対象に周知すること。"},{"id":"4-1-6-1","level":3,"title":"パスワード管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":110,"description":"・紙媒体への記載及び施錠保管、パスワード管理アプリの利用等により、パスワードを安全に保管するよう社内ルールを定めること。"},{"id":"4-1-6-2","level":3,"title":"パスワード管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":111,"description":"・パスワードの漏洩が判明した場合、又はその疑いがある場合に速やかにパスワードを変更するための手順を定めること。"},{"id":"4-1-6-3","level":3,"title":"パスワード管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":112,"description":"・No.4-1-6-1及びNo.4-1-6-2で定めたパスワードの管理に関するルールについて、役員、従業員、派遣社員及び受入出向者を対象に周知すること。"},{"id":"4-1-7-1","level":3,"title":"アクセス権の管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":113,"description":"・業務で利用するシステム及びパソコンへのログオン時のユーザのアクセス権並びに機密上の配慮が必要な場所及び部屋への入室について、以下の内容の管理ルールを定めること。\n- アクセス権の発行・変更・削除は申請・承認制であること。\n- 与える入室許可・アクセス権の範囲は必要な範囲に限定すること。\n- 入室権限及びアクセス権の棚卸について定めていること。\n- 与えた入室許可・アクセス権の申請書又は台帳を管理していること。"},{"id":"4-1-7-2","level":4,"title":"アクセス権の管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":114,"description":"・年１回以上の頻度で役員、従業員、派遣社員及び受入出向者に付与したアクセス権の棚卸を実施すること。"},{"id":"4-1-7-3","level":4,"title":"アクセス権の管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":115,"description":"・重要な機密情報を扱うシステムは、アクセス権を付与するための条件を定めること。"},{"id":"4-1-7-4","level":4,"title":"アクセス権の管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":116,"description":"・重要な機密情報を扱うシステムにおけるアクセス権の設定に当たっては、システム管理者の要件及び設定手順を定めること。"},{"id":"4-1-7-5","level":4,"title":"アクセス権の管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":117,"description":"・重要な機密情報を扱うシステムは、ユーザ及び管理者ごとに必要最小限の権限を付与し、個人に権限が集中しない環境とすること。"},{"id":"4-1-7-6","level":4,"title":"アクセス権の管理ルール","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":118,"description":"・重要な機密情報を扱うシステムは、付与したアクセス権の運用/利用状況を監視する仕組みを整備すること。"},{"id":"4-1-8-1","level":4,"title":"サーバ設置エリアへの入退室管理","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":119,"description":"・サーバの設置エリアに入場可能な者を定めること。 "},{"id":"4-1-8-2","level":4,"title":"サーバ設置エリアへの入退室管理","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":120,"description":"・サーバの設置に当たって、以下のいずれかの安全確保策を適用すること。\n- サーバの設置エリアを施錠すること。\n- 施錠が出来ないエリアにサーバが設置されている場合、サーバを専用ラックに入れて施錠すること。"},{"id":"4-1-8-3","level":4,"title":"サーバ設置エリアへの入退室管理","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":121,"description":"・No.4-1-8-2におけるサーバの設置エリア又は専用ラックの鍵等について、管理者を定めたうえで安全に管理すること。"},{"id":"4-1-8-4","level":4,"title":"サーバ設置エリアへの入退室管理","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":122,"description":"・入退場日時及び入場者氏名を含めて、サーバの設置エリアの入退場記録を取得し、少なくとも6 ヶ月間保管すること。"},{"id":"4-1-9-1","level":4,"title":"可搬媒体の制限","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":123,"description":"・パソコン、スマートデバイス、カメラ及び外部記憶媒体(個人所有機器の業務利用(BYOD)を含む。)を対象とした社内への持込みルールを定めること。\n"},{"id":"4-1-9-2","level":4,"title":"可搬媒体の制限","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":124,"description":"・パソコン、スマートデバイス、カメラ、外部記憶媒体(個人所有機器の業務利用(BYOD)を含む。)及び印刷物(図面等の機密書類)に関する社外への持出しルールを定めること。"},{"id":"4-1-9-3","level":4,"title":"可搬媒体の制限","version":"SCS-400-v1.1-2026-10-29","category":"ログイン・権限","position":125,"description":"・年1回以上の頻度でNo.4-1-9-1及びNo.4-1-9-2で定めたパソコン、スマートデバイス、カメラ及び外部記憶媒体(個人所有機器(BYOD)を含む。)における持込みルール及び持出しルールの内容及び遵守状況について点検すること。"},{"id":"4-2-1-1","level":4,"title":"セキュリティの意識向上のための教育・研修","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":126,"description":"・経営層が情報セキュリティに関する役割及び責任を理解するための機会を設けること。"},{"id":"4-2-1-2","level":4,"title":"セキュリティの意識向上のための教育・研修","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":127,"description":"・セキュリティに関する職場特有のリスクの理解及びルールの遵守が必要な場合、職場単位で重要なルール及びリスクについて、年１回以上の頻度で周知すること。"},{"id":"4-2-1-3","level":4,"title":"セキュリティの意識向上のための教育・研修","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":128,"description":"・以下のトピックについて、役員、従業員、派遣社員及び受入出向者を対象に、新規受入れ時、かつ、年１回以上、教育資料配布・掲示、e ラーニング、集合教育等による教育・研修を実施すること。\n- 電子メールによるマルウェア感染の予防\n- Web 閲覧によるマルウェア感染の予防\n- 機密区分の定義と取扱い"},{"id":"4-2-1-4","level":4,"title":"セキュリティの意識向上のための教育・研修","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":129,"description":"・No.4-2-1-3で実施した教育・研修の実施状況を記録し、保管すること。"},{"id":"4-2-1-5","level":4,"title":"セキュリティの意識向上のための教育・研修","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":130,"description":"・年１回以上の頻度でセキュリティの意識向上のための教育・研修の実施内容について点検すること。"},{"id":"4-2-2-1","level":3,"title":"セキュリティインシデント発生時の教育・訓練","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":131,"description":"・役員、従業員、派遣社員及び受入出向者を対象に、新規受入れ時、かつ、年1回以上の頻度で、セキュリティインシデント発生時の対応について、教育資料の配布・掲示に加え、e ラーニング又は集合教育による教育・訓練を実施すること。"},{"id":"4-2-2-2","level":3,"title":"セキュリティインシデント発生時の教育・訓練","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":132,"description":"・No.4-2-2-1で実施した教育・訓練の実施内容、実施方法、実施時期及び受講状況を記録し、保管すること。"},{"id":"4-2-2-3","level":3,"title":"セキュリティインシデント発生時の教育・訓練","version":"SCS-400-v1.1-2026-10-29","category":"教育","position":133,"description":"・年１回以上の頻度でセキュリティインシデント発生時の対応に関する教育・訓練の実施内容について点検すること。"},{"id":"4-3-1-1","level":4,"title":"データの暗号化","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":134,"description":"・社外に持ち出すパソコン及び記憶媒体の機密情報を暗号化するルールを定め、役員、従業員、派遣社員及び受入出向者を対象に周知すること。"},{"id":"4-3-1-2","level":4,"title":"データの暗号化","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":135,"description":"・重要な機密情報を暗号化するルールを定め、役員、従業員、派遣社員及び受入出向者を対象に周知すること。"},{"id":"4-3-2-1","level":4,"title":"データの保管ルール","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":136,"description":"・マルウェアによる被害を受けた場合に業務に支障をきたすデータはパソコン以外の社内ネットワーク(クラウドサービスを含む。)上の相対的に安全な区域にあるサーバに保管するようルールを定め、役員、従業員、派遣社員及び受入出向者を対象に周知すること。"},{"id":"4-3-3-1","level":4,"title":"取引先との情報共有ルール","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":137,"description":"・取引先との情報共有及び情報送信に関して、以下をルールとして定め、役員、従業員、派遣社員及び受入出向者へ周知すること。\n-社外とファイル共有する場合は、信頼できる相手とのみ共有すること。\n-社外へファイル転送をする場合は、送信履歴を残すこと。"},{"id":"4-3-4-1","level":3,"title":"適切なバックアップ","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":138,"description":"・取得対象、取得頻度及び保管期間を定めて自社で取り扱うデータのバックアップを取得すること。"},{"id":"4-3-4-2","level":3,"title":"適切なバックアップ","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":139,"description":"・重要な機密情報については、No.4-3-4-1におけるバックアップに加えて、遠隔地バックアップを実施すること。"},{"id":"4-3-4-3","level":3,"title":"適切なバックアップ","version":"SCS-400-v1.1-2026-10-29","category":"データ","position":140,"description":"・バックアップ対象ごとにリストア手順書を整備すること。"},{"id":"4-4-1-1","level":3,"title":"情報機器、OS及びソフトウェアの安全な構成","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":141,"description":"・パソコン、サーバ及びスマートデバイスで利用を許可していないソフトウェアをすべて削除若しくは無効化するか、又は利用を許可するソフトウェア以外を自由にインストールできないようにすること。"},{"id":"4-4-1-2","level":3,"title":"情報機器、OS及びソフトウェアの安全な構成","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":142,"description":"・外部記録媒体を使用する端末について自動実行(auto-run)又は自動再生(auto-play)を無効化すること。"},{"id":"4-4-1-3","level":3,"title":"情報機器、OS及びソフトウェアの安全な構成","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":143,"description":"・サーバ及びネットワーク機器の設定変更を申請・承認制にすること。"},{"id":"4-4-1-4","level":4,"title":"情報機器、OS及びソフトウェアの安全な構成","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":144,"description":"・パソコン及びサーバ上で不要サービス及びプロトコルを無効化すること。"},{"id":"4-4-1-5","level":4,"title":"情報機器、OS及びソフトウェアの安全な構成","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":145,"description":"・パソコン及びサーバ上で使用されているデフォルトユーザ ID の利用を停止するか、又はログインに当たって多要素認証等の強固な認証を用いること。"},{"id":"4-4-1-6","level":4,"title":"情報機器、OS及びソフトウェアの安全な構成","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":146,"description":"・利用するOS及びソフトウェアについて、標準構成・設定ルールを定めること。"},{"id":"4-4-2-1","level":4,"title":"サポート期限の切れたOS及びソフトウェアへの対策","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":147,"description":"・利用するOS及びソフトウェアについて、サポートのあるものを利用すること。\n・やむを得ずサポート切れのOS及びソフトウェアをそのまま利用する場合(例えば、代替システムを調達する必要があり、直ちに更改できない場合)は更改計画を策定した上で、更改するまでの間、脆弱性悪用のリスクを低減する対策を実施すること。"},{"id":"4-4-3-1","level":4,"title":"ログの取得","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":148,"description":"・インシデント発生時に調査を円滑に行うために必要なログとして、以下を取得及び保管すること。(※)\n[取得するログ(保管期間)]\n-ファイアウォールのログ(6 カ月)　※取引先と接続する閉域網の入口に設置されるものも含む。\n 取得項目：日時、送信元 IP アドレス及び送信先 IP アドレス\n-プロキシサーバのログ(6 カ月)\n 取得項目：日時、リクエスト元 IP アドレス及びURL\n-認証サーバのログ(6 カ月)\n 取得項目：日時、接続元 IP アドレス、ユーザID及び成功/失敗\n\n※クラウドサービスの利用も対象に含む。\n※利用するクラウドサービス又はシステム構成の仕様上、上記の要件を満たせない場合は、インシデント発生時の調査ができるよう、他の機器又は機能を利用して上記の要件に相当するログを取得及び保管すること。"},{"id":"4-4-3-2","level":4,"title":"ログの取得","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":149,"description":"・No.4-4-3-1で取得及び保管を求めるログを脅威から保護するため、ログを保存する媒体及びシステムにインターネット経由でアクセスする場合は、常にNo.4-1-3-3で示す要素を利用した多要素認証を使用すること。"},{"id":"4-4-3-3","level":4,"title":"ログの取得","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":150,"description":"・No.4-4-3-1で取得及び保管を求めるログのうち、認証サーバのログについては、月1回以上の頻度でモニタリングを実施し、不審な認証試行を検知すること。"},{"id":"4-4-4-1","level":3,"title":"セキュリティパッチ・アップデートの手続","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":151,"description":"・情報機器、OS及びソフトウェアについて、以下の状態とすること。\n‒ライセンスが付与され、サポートされている。\n‒サポートが終了した場合に削除されるか、又はインターネットとの全てのトラフィックを遮断することで適用範囲から削除される。\n‒やむを得ず、サポートが終了したものを利用する場合、脆弱性悪用のリスクを低減する対策を実施している。\n‒可能であれば、自動アップデートが有効化されている。"},{"id":"4-4-4-2","level":3,"title":"セキュリティパッチ・アップデートの手続","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":152,"description":"・利用している機能又は設定に関して、以下のいずれかに該当するアップデートプログラムがリリースされてから\n14日以内に、アップデートすること。\n- 当該アップデートが、ベンダーにより「重大」(Critical)又は 「高リスク」(High Risk)と説明される脆弱性を修正するものである。\n- 当該アップデートが、CVSSの基本値が7.0以上の脆弱性を修正するものである。\n- 当該アップデートが修正する脆弱性のレベルの詳細がベンダーから提供されていない。 \n・やむを得ず上記のとおりアップデートができない場合(例えば、動作検証に一定期間を要し、期限内にアップデートが完了しない場合)は、アップデート適用までの間、脆弱性悪用のリスクを低減する対策を実施すること。\n\n[対象]\n-会社支給のパソコンの OS、ブラウザ及びOffice ソフト \n-サーバの OS及びミドルウェア \n-会社支給のスマートデバイスのOS及びアプリ \n-インターネットとの境界に設置されているネットワーク機器のOS及びファームウェア"},{"id":"4-4-4-3","level":4,"title":"セキュリティパッチ・アップデートの手続","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":153,"description":"・インターネットとの境界に設置されているネットワーク機器のOS及びファームウェアについては、CVSS 基本値 7.0以上の脆弱性を有していないこと。"},{"id":"4-4-5-1","level":3,"title":"マルウェア感染からの保護","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":154,"description":"・ネットワークに接続しているすべてのパソコン及びサーバに、マルウェア対策ソフトウェアを導入すること。\n"},{"id":"4-4-5-2","level":3,"title":"マルウェア感染からの保護","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":155,"description":"・パソコン及びサーバごとにマルウェア対策ソフトのスキャン範囲及び頻度を定め、スキャンを実行すること。"},{"id":"4-4-5-3","level":3,"title":"マルウェア感染からの保護","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":156,"description":"・マルウェア対策ソフトウェアのパターンファイルを、ベンダーの推奨に従ってアップデートすること。"},{"id":"4-4-5-4","level":4,"title":"マルウェア感染からの保護","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":157,"description":"・パソコン/Web ゲートウェイを対象に、不正な Web サイトへのアクセスを制限すること。"},{"id":"4-4-5-5","level":4,"title":"マルウェア感染からの保護","version":"SCS-400-v1.1-2026-10-29","category":"システム・機器の設定","position":158,"description":"・メールによるマルウェア感染を防止するため、メールゲートウェイ、メールサーバ等でマルウェアチェックを実施すること。"},{"id":"4-5-1-1","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":159,"description":"・全てのファイアウォール(又はファイアウォール機能を持つネットワーク機器)及びルータについて、デフォルトの管理パスワードを強固で一意のパスワードに変更する、又はリモートアクセスを完全に無効化すること。"},{"id":"4-5-1-2","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":160,"description":"・ファイアウォール(又はファイアウォール機能を持つネットワーク機器)及びルータのパスワードを変更する手順を定めること。\n"},{"id":"4-5-1-3","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":161,"description":"・ファイアウォール(又はファイアウォール機能を持つネットワーク機器)及びルータに係る認証は、No.4-1-5で定めるパスワード設定等に関する評価基準を満たすこと。"},{"id":"4-5-1-4","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":162,"description":"・全てのファイアウォール(又はファイアウォール機能を持つネットワーク機器)について、認証されていないインバウンド通信を遮断すること。"},{"id":"4-5-1-5","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":163,"description":"・全てのファイアウォール(又はファイアウォール機能を持つネットワーク機器)について、インバウンド通信に関するファイアウォール・ルールが定められていること。"},{"id":"4-5-1-6","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":164,"description":"・全てのファイアウォール(又はファイアウォール機能を持つネットワーク機器)について、不要になったファイアウォール・ルールを速やかに削除又は無効化すること。\n"},{"id":"4-5-1-7","level":3,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":165,"description":"・ファイアウォール・ルールの変更をインターネット経由で行う場合、No.4-1-3-3で示す認証要素を利用した多要素認証を適用するか、又は信頼できるIPアドレスにアクセスを制限すること。"},{"id":"4-5-1-8","level":4,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":166,"description":"・利用中のOSが対応していない場合を除いて、すべてのパソコン及びサーバにおいて、ソフトウェアファイアウォールを有効化すること。"},{"id":"4-5-1-9","level":4,"title":"ネットワーク境界防護","version":"SCS-400-v1.1-2026-10-29","category":"ネットワーク","position":167,"description":"・社外公開サーバ及び重要な機密情報を扱うサーバについて、それぞれ専用のネットワークセグメントに設置し、セグメント内外のアクセスを必要最小限に限定すること。"},{"id":"5-1-1-1","level":3,"title":"ネットワーク接続・データの監視","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":168,"description":"・社内外ネットワークの境界又は端末において、インターネットから社内への通信及び社内から不正なサーバへの通信の双方について、不正アクセスをリアルタイム検知・遮断する仕組みを導入すること。"},{"id":"5-1-1-2","level":3,"title":"ネットワーク接続・データの監視","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":169,"description":"・ネットワーク機器のログ及びアラートを分析し、セキュリティ担当部署の担当者又は管理者により不審な事象が発見された場合に、それがセキュリティインシデントに該当するかが判断されること。"},{"id":"5-1-1-3","level":3,"title":"ネットワーク接続・データの監視","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":170,"description":"・No.5-1-1-1で設置したネットワーク機器又はサービスについて、以下の要件を満たす異常時に通知する仕組みを導入すること。\n-アラートが速やかに発報されること。\n-インシデントの速報レポートが作成され、通知されること。"},{"id":"5-1-2-1","level":4,"title":"情報機器及びソフトウェアの挙動監視","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":171,"description":"・会社支給のパソコンを対象に、社内で利用を許可するソフトウェアの一覧を作成すること。"},{"id":"5-1-2-2","level":4,"title":"情報機器及びソフトウェアの挙動監視","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":172,"description":"・年1回以上の頻度で会社支給のパソコンにおけるソフトウェアのインストール状況について点検すること。"},{"id":"5-1-2-3","level":4,"title":"情報機器及びソフトウェアの挙動監視","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":173,"description":"・外部から受け取ったファイルについて安全性を確認するため、マルウェア対策ソフトのリアルタイムスキャンを実行する、又は仮想環境上で安全性を確認する仕組みを整備する。"},{"id":"5-2-1-1","level":4,"title":"セキュリティインシデントのレベルごとの対象範囲","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":174,"description":"・自社におけるセキュリティインシデントのレベル及びレベルごとの対象範囲を定め、役員、従業員、派遣社員及び受入出向者に周知すること。"},{"id":"5-2-1-2","level":4,"title":"セキュリティインシデントのレベルごとの対象範囲","version":"SCS-400-v1.1-2026-10-29","category":"監視","position":175,"description":"・No.4-4-3-3において不審な認証試行を検知した場合又はNo.5-1-1-1で導入されるネットワーク機器若しくはサービスからのアラートを受け取った場合は、No.5-2-1-1で定めたレベル及び対象範囲に基づき、どのレベルのインシデントに該当するかを分析し、判断すること。"},{"id":"6-1-1-1","level":3,"title":"インシデント対応手順","version":"SCS-400-v1.1-2026-10-29","category":"事故対応","position":176,"description":"・以下の手順を含んだセキュリティインシデントへの対応手順を定めること。\n①発見報告、 ②初動、③調査・対応、④復旧、⑤最終報告\n"},{"id":"6-1-1-2","level":3,"title":"インシデント対応手順","version":"SCS-400-v1.1-2026-10-29","category":"事故対応","position":177,"description":"・セキュリティインシデント発生時における社内外組織(関係当局及び所管省庁を含む。)の連絡先及び報告・情報共有ルートを定めること。"},{"id":"6-1-1-3","level":3,"title":"インシデント対応手順","version":"SCS-400-v1.1-2026-10-29","category":"事故対応","position":178,"description":"・セキュリティインシデント発生時におけるセキュリティを統括する役員(例えば、CISOを設置する会社の場合は、当該CISO)及びセキュリティ担当部署の役割・責任を定めること。"},{"id":"6-1-1-4","level":3,"title":"インシデント対応手順","version":"SCS-400-v1.1-2026-10-29","category":"事故対応","position":179,"description":"・年1回以上の頻度でNo.6-1-1-2及びNo.6-1-1-3にて定めたセキュリティインシデント発生時の体制について点検すること。"},{"id":"6-1-1-5","level":3,"title":"インシデント対応手順","version":"SCS-400-v1.1-2026-10-29","category":"事故対応","position":180,"description":"・セキュリティインシデントの報告フォーマットを整備すること。"},{"id":"6-1-1-6","level":3,"title":"インシデント対応手順","version":"SCS-400-v1.1-2026-10-29","category":"事故対応","position":181,"description":"・年１回以上及び社内外で重大なセキュリティインシデントが発生した際に、インシデント事例及びその対応策を社内部署へ共有していること。"},{"id":"7-1-1-1","level":3,"title":"事業継続要件に沿った復旧準備","version":"SCS-400-v1.1-2026-10-29","category":"復旧","position":182,"description":"・事業継続上重要なシステムについて、サイバー攻撃を念頭に、業務の目標復旧レベルを定めたうえで、当該レベルまで業務を回復するために必要な対策を、以下の例を参考として整備すること。\n[復旧のための対策(例)]\n- システムによる業務継続(例:予備機、クラウド環境等により待機系を整備する。)\n- 人手による業務継続(例:電話、FAX等による連絡又は業務の実施に備え、影響のある取引先の連絡先及び複数の連絡手段を整備する。)"},{"id":"7-1-1-2","level":4,"title":"事業継続要件に沿った復旧準備","version":"SCS-400-v1.1-2026-10-29","category":"復旧","position":183,"description":"・事業継続上重要なシステムについて、サイバー攻撃を念頭に、以下の対策を構じること。\n- 目標復旧時点への復旧ができるようにNo.4-3-4-1及びNo.4-3-4-2で取得したバックアップを保管すること。\n- No.4-3-4-3で定めたリストア手順書どおりに、かつ、目標復旧時間内でバックアップの復元ができることを確認すること。"}]$seed$::jsonb);

insert into milqa_private.oidc_clients select * from jsonb_populate_recordset(null::milqa_private.oidc_clients, $seed$[{"issuer":"https://www.kagimo.app","enabled":true,"client_id":"milqa"}]$seed$::jsonb);

do $extension$ begin
 if not exists(select 1 from pg_extension where extname='pg_cron') then
  create extension pg_cron with schema pg_catalog;
 end if;
end $extension$;

grant usage on schema cron to postgres;

grant all privileges on all tables in schema cron to postgres;

select cron.schedule('milqa-expired-document-metadata','*/15 * * * *', $job$
 delete from milqa_preparation.document_jobs where expires_at<=clock_timestamp();
 delete from cron.job_run_details where jobid=(select jobid from cron.job where jobname='milqa-expired-document-metadata') and end_time<now()-interval '1 day';
$job$);
