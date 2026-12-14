begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();ma uuid:=gen_random_uuid();mb uuid:=gen_random_uuid();subject text:='workspace-test-'||gen_random_uuid();stamp bigint:=extract(epoch from now())::bigint;
begin
 insert into milqa.companies(id,name) values(a,'workspace transaction test A'),(b,'workspace transaction test B');
 insert into milqa.members(id,company_id,external_issuer,external_subject,display_name,role) values(ma,a,'https://www.kagimo.app',subject,'transaction test','owner'),(mb,b,'https://www.kagimo.app',subject||'-b','transaction test','owner');
 insert into milqa_private.company_identities(company_id,issuer,client_id,external_org_id) values(a,'https://www.kagimo.app','milqa',a::text),(b,'https://www.kagimo.app','milqa',b::text);
 perform set_config('milqa.test.a',a::text,true);perform set_config('milqa.test.b',b::text,true);perform set_config('milqa.test.ma',ma::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('iss','https://www.kagimo.app','aud','milqa','role','authenticated','sub',subject,'auth_time',stamp,'exp',stamp+1800,'milqa',jsonb_build_object('client_id','milqa','version',1,'assurance',jsonb_build_object('auth_time',stamp,'acr','urn:kagimo:acr:webauthn-uv','amr',jsonb_build_array('webauthn','user_verification')),'organizations',jsonb_build_array(jsonb_build_object('id',a::text,'role','owner'))))::text,true);
end;$$;
set local role authenticated;
select public.milqa_workspace_save('schedule','{"entries":[{"title":"test plan","date":"2027-01-01","done":false}]}',0);
select public.milqa_workspace_save('regulations','{"text":"test regulation","results":[]}',0);
do $$
begin
 if (public.milqa_workspace_read()#>>'{schedule,revision}')::integer<>1 then raise exception 'save/read failed';end if;
 if not exists(select 1 from milqa_preparation.workspace_sections where section='regulations' and expires_at=created_at+interval '7 days') then raise exception 'expiry failed';end if;
 begin perform public.milqa_workspace_save('schedule','{"entries":[]}',0);raise exception 'stale revision accepted';exception when serialization_failure then null;end;
 begin perform public.milqa_workspace_save('schedule','{"entries":[{"title":"invalid","done":true}]}',1);raise exception 'invalid data accepted';exception when invalid_parameter_value then null;end;
 begin insert into milqa_preparation.workspace_sections(company_id,section,data,updated_by) values(current_setting('milqa.test.b')::uuid,'schedule','{"entries":[]}',current_setting('milqa.test.ma')::uuid);raise exception 'cross-company insert accepted';exception when insufficient_privilege then null;end;
 if exists(select 1 from milqa_preparation.workspace_sections where company_id=current_setting('milqa.test.b')::uuid) then raise exception 'cross-company read accepted';end if;
 perform public.milqa_workspace_save('schedule','{"entries":[{"title":"updated","date":"2027-01-01","done":true}]}',1);
 if (public.milqa_workspace_read()#>>'{schedule,revision}')::integer<>2 then raise exception 'update failed';end if;
 perform public.milqa_workspace_delete('schedule',2);
 if public.milqa_workspace_read() ? 'schedule' then raise exception 'delete failed';end if;
end;$$;
do $$
begin
 perform public.milqa_workspace_save('scope','{"unit":"corporation","answers":{"2":"全社","7":"顧客名簿"}}',0);
 if public.milqa_workspace_read()#>>'{scope,data,answers,7}'<>'顧客名簿' then raise exception 'scope save failed';end if;
 begin perform public.milqa_workspace_save('scope','{"unit":"branch","answers":{}}',1);raise exception 'unknown scope unit accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('scope','{"answers":{"99":"x"}}',1);raise exception 'unknown scope question accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('scope','{"answers":{"2":1}}',1);raise exception 'non-text scope answer accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('scope','{"answers":{},"extra":true}',1);raise exception 'extra scope field accepted';exception when invalid_parameter_value then null;end;
 if public.milqa_workspace_read() ? 'scope' is not true then raise exception 'scope missing';end if;
 perform public.milqa_workspace_save('registration','{"records":[{"target":3,"reviewer":"山田 太郎","reviewerOrg":"○○事務所","reviewedOn":"2027-01-20","declarerTitle":"代表取締役","declarer":"堂本","declaredOn":"2027-01-25","registeredOn":"2027-02-10","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","fileName":"sheet.pdf"}]}',0);
 if public.milqa_workspace_read()#>>'{registration,data,records,0,sha256}'<>'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' then raise exception 'registration save failed';end if;
 begin perform public.milqa_workspace_save('registration','{"records":[{"target":3,"reviewer":"a","reviewedOn":"2027-01-20","declarerTitle":"b","declarer":"c","declaredOn":"2027-01-25","sha256":"XYZ"}]}',1);raise exception 'bad hash accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('registration','{"records":[{"target":5,"reviewer":"a","reviewedOn":"2027-01-20","declarerTitle":"b","declarer":"c","declaredOn":"2027-01-25","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}',1);raise exception 'bad target accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('registration','{"records":[{"target":3,"reviewer":"a","reviewedOn":"2027-02-30","declarerTitle":"b","declarer":"c","declaredOn":"2027-01-25","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}',1);raise exception 'bad date accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('registration','{"records":[{"target":3,"reviewer":" ","reviewedOn":"2027-01-20","declarerTitle":"b","declarer":"c","declaredOn":"2027-01-25","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}]}',1);raise exception 'blank reviewer accepted';exception when invalid_parameter_value then null;end;
 begin perform public.milqa_workspace_save('registration','{"records":[{"target":3,"reviewer":"a","reviewedOn":"2027-01-20","declarerTitle":"b","declarer":"c","declaredOn":"2027-01-25","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","pdf":"x"}]}',1);raise exception 'extra registration field accepted';exception when invalid_parameter_value then null;end;
end;$$;
reset role;
update milqa_preparation.workspace_sections set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where company_id=current_setting('milqa.test.a')::uuid and section='regulations';
set local role authenticated;
do $$begin if public.milqa_workspace_read() ? 'regulations' then raise exception 'expired regulation visible';end if;end;$$;
select set_config('request.jwt.claims',jsonb_set(current_setting('request.jwt.claims')::jsonb,'{milqa,organizations,0,role}','"viewer"')::text,true);
do $$begin begin perform public.milqa_workspace_read();raise exception 'viewer gained editor permissions';exception when insufficient_privilege then null;end;end;$$;
set local role anon;
do $$begin begin perform public.milqa_workspace_read();raise exception 'anonymous read accepted';exception when insufficient_privilege then null;end;end;$$;
rollback;
