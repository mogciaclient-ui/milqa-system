begin;
select set_config('files_test.a',gen_random_uuid()::text,true),set_config('files_test.b',gen_random_uuid()::text,true),set_config('files_test.upload',gen_random_uuid()::text,true),set_config('files_test.evidence',gen_random_uuid()::text,true);
insert into milqa.companies(id,name) values(current_setting('files_test.a')::uuid,'Files RLS A'),(current_setting('files_test.b')::uuid,'Files RLS B');
insert into milqa_private.company_identities values(current_setting('files_test.a')::uuid,'https://www.kagimo.app','milqa','files-org-a'),(current_setting('files_test.b')::uuid,'https://www.kagimo.app','milqa','files-org-b');
insert into milqa.members(company_id,external_issuer,external_subject,display_name,role) values(current_setting('files_test.a')::uuid,'https://www.kagimo.app','files-owner','Files Owner','owner'),(current_setting('files_test.a')::uuid,'https://www.kagimo.app','files-editor','Files Editor','editor'),(current_setting('files_test.a')::uuid,'https://www.kagimo.app','files-viewer','Files Viewer','viewer'),(current_setting('files_test.b')::uuid,'https://www.kagimo.app','files-other','Files Other','owner');
do $$begin
 begin
  insert into milqa.members(company_id,external_issuer,external_subject,display_name,role)
  values(current_setting('files_test.b')::uuid,'https://www.kagimo.app','files-owner','Duplicate','owner');
  raise exception 'one account registered to two companies';
 exception when unique_violation then null;end;
end;$$;
create function pg_temp.files_claims(subject text,org text,product_role text) returns jsonb language sql as $$ select jsonb_build_object('iss','https://www.kagimo.app','sub',subject,'aud','milqa','role','authenticated','exp',extract(epoch from now())::bigint+600,'auth_time',extract(epoch from now())::bigint-1,'milqa',jsonb_build_object('version',1,'client_id','milqa','organizations',jsonb_build_array(jsonb_build_object('id',org,'name',org,'role',product_role)),'assurance',jsonb_build_object('acr','urn:kagimo:acr:webauthn-uv','amr',jsonb_build_array('webauthn','user_verification'),'auth_time',extract(epoch from now())::bigint-1))); $$;
create function pg_temp.files_assert(ok boolean,message text) returns void language plpgsql as $$ begin if ok is distinct from true then raise exception 'FAILED: %',message; end if; end; $$;

set local role authenticated;
select set_config('request.jwt.claims','{"iss":"https://sviwrwzhpoqhmuwopftd.supabase.co/auth/v1","sub":"11111111-1111-4111-8111-111111111111","aud":"authenticated","role":"authenticated","aal":"aal2"}',true);
do $$begin
 if milqa_private.request_valid() then raise exception 'retired Supabase login accepted';end if;
 begin perform public.milqa_prepare_read();raise exception 'legacy identity reached company data';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claims',pg_temp.files_claims('files-owner','files-org-a','owner')::text,true);
select pg_temp.files_assert((public.milqa_prepare_read()->>'target') is null,'new account has no invented target');
select public.milqa_prepare_target(3::smallint,0);
select pg_temp.files_assert(jsonb_array_length(public.milqa_prepare_read()->'items')>0,'star checklist available');
select set_config('prepare_test.item',(public.milqa_prepare_read()->'items'->0->>'id'),true);
do $$begin
 begin perform public.milqa_prepare_answer(current_setting('prepare_test.item'),'partial','{}'::jsonb,null);raise exception 'partial accepted for star 3';exception when sqlstate '22023' then null;end;
 begin perform public.milqa_prepare_answer(current_setting('prepare_test.item'),'na','{}'::jsonb,null);raise exception 'not-applicable without reason accepted';exception when sqlstate '22023' then null;end;
 begin perform public.milqa_prepare_answer(current_setting('prepare_test.item'),'done','{"texts":["a"],"extra":1}'::jsonb,null);raise exception 'unknown answer field accepted';exception when sqlstate '22023' then null;end;
 begin perform public.milqa_prepare_answer(current_setting('prepare_test.item'),'done','{"lastDate":"2026-02-31"}'::jsonb,null);raise exception 'invalid date accepted';exception when sqlstate '22023' then null;end;
end;$$;
select public.milqa_prepare_answer(current_setting('prepare_test.item'),'done','{"texts":["情報セキュリティ管理規程 第3条"],"frequency":"年1回","lastDate":"2026-04-15"}'::jsonb,null);
select pg_temp.files_assert((public.milqa_prepare_read()->'answers'->0->>'status')='done','answer persisted');
select pg_temp.files_assert((public.milqa_prepare_read()->'answers'->0->'details'->>'lastDate')='2026-04-15','answer field persisted');
do $$begin
 begin perform public.milqa_prepare_answer(current_setting('prepare_test.item'),'todo','{}'::jsonb,null);raise exception 'stale overwrite accepted';exception when serialization_failure then null;end;
 begin insert into milqa_preparation.assessments(company_id) values(current_setting('files_test.b')::uuid);raise exception 'other company write';exception when insufficient_privilege then null;end;
 begin perform public.milqa_prepare_target(4::smallint,0);raise exception 'stale target accepted';exception when serialization_failure then null;end;
end;$$;
select set_config('prepare_test.document',gen_random_uuid()::text,true);
select public.milqa_prepare_document_create(current_setting('prepare_test.document')::uuid,'policy');
select public.milqa_prepare_document_finish(current_setting('prepare_test.document')::uuid,true);
select pg_temp.files_assert((public.milqa_prepare_document_get(current_setting('prepare_test.document')::uuid)->>'status')='ready','document metadata only');
do $$begin
 -- 書類ごとの種類（password など）は作れる。確認用なので作ったものはその場で取り消す
 begin
  if (public.milqa_prepare_document_create(gen_random_uuid(),'password')->>'kind') is distinct from 'password' then raise exception 'FAILED: paper document kind';end if;
  if (public.milqa_prepare_document_create(gen_random_uuid(),'netmap')->>'kind') is distinct from 'netmap' then raise exception 'FAILED: star4 document kind';end if;
  raise exception using errcode='P0099';
 exception when sqlstate 'P0099' then null;end;
 begin perform public.milqa_prepare_document_create(gen_random_uuid(),'unknown');raise exception 'unknown document kind accepted';exception when invalid_parameter_value then null;end;
end;$$;
do $$begin
 begin update milqa_preparation.document_jobs set expires_at=now()+interval '1 year' where id=current_setting('prepare_test.document')::uuid;raise exception 'retention extension allowed';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claims',pg_temp.files_claims('files-other','files-org-b','owner')::text,true);
do $$begin
 begin perform public.milqa_prepare_document_get(current_setting('prepare_test.document')::uuid);raise exception 'other company document exposed';exception when insufficient_privilege then null;end;
 begin perform public.milqa_prepare_document_delete(current_setting('prepare_test.document')::uuid);raise exception 'other company document deleted';exception when insufficient_privilege then null;end;
 if exists(select 1 from milqa_preparation.answers where company_id=current_setting('files_test.a')::uuid) then raise exception 'other company answers exposed';end if;
end;$$;
select set_config('request.jwt.claims',pg_temp.files_claims('files-viewer','files-org-a','owner')::text,true);
do $$begin
 begin perform public.milqa_prepare_read();raise exception 'viewer escalated';exception when insufficient_privilege then null;end;
end;$$;
reset role;
update milqa_preparation.document_jobs set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=current_setting('prepare_test.document')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',pg_temp.files_claims('files-owner','files-org-a','owner')::text,true);
do $$begin
 begin perform public.milqa_prepare_document_get(current_setting('prepare_test.document')::uuid);raise exception 'expired document exposed';exception when no_data_found then null;end;
end;$$;
select pg_temp.files_assert(jsonb_array_length(public.milqa_prepare_read()->'documents')=0,'expired metadata hidden from list');
select public.milqa_prepare_document_delete(current_setting('prepare_test.document')::uuid);
select public.milqa_prepare_document_deleted(current_setting('prepare_test.document')::uuid);
reset role;
select set_config('prepare_test.unexpired',gen_random_uuid()::text,true);
insert into milqa_preparation.document_jobs(id,company_id,kind,created_by)
select current_setting('prepare_test.unexpired')::uuid,company_id,kind,created_by from milqa_preparation.document_jobs where id=current_setting('prepare_test.document')::uuid;
do $$declare command text;begin
 select j.command into strict command from cron.job j where jobname='milqa-expired-document-metadata' and active and schedule='*/15 * * * *';
 execute command;
end;$$;
select pg_temp.files_assert(exists(select 1 from milqa_preparation.document_jobs where id=current_setting('prepare_test.unexpired')::uuid),'unexpired metadata preserved');
select pg_temp.files_assert(not exists(select 1 from milqa_preparation.document_jobs where id=current_setting('prepare_test.document')::uuid),'expired metadata physically deleted');
select pg_temp.files_assert(to_regclass('milqa_preparation.activity_logs') is null,'activity log removed');
update milqa.members set active=false where external_subject='files-owner';
set local role authenticated;
do $$begin
 begin perform public.milqa_prepare_read();raise exception 'revoked member accepted';exception when insufficient_privilege then null;end;
end;$$;
set local role anon;
do $$begin
 begin perform public.milqa_prepare_read();raise exception 'anonymous access';exception when insufficient_privilege then null;end;
end;$$;
reset role;
select 'PASS: company resolution, direct RLS, account revocation, concurrency, document ownership/expiry/deletion, immutable retention and anonymous denial' as result;
rollback;
