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

do $$
declare f uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); state jsonb;
begin
 perform public.milqa_file_create(f,'evidence','attachment-test.txt','text/plain',20);
 if jsonb_array_length(public.milqa_file_list())<>0 then raise exception 'unfinished visible';end if;
 perform public.milqa_file_ready(f);
 if public.milqa_file_get(f)->>'status'<>'ready' then raise exception 'not ready';end if;
 perform public.milqa_workspace_save('evidence',jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('name','fixture','item','','date','2026-12-12T00:00:00Z','fileId',f))),0);
 perform public.milqa_workspace_save('questionnaire',jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('question','fixture','answer','','row',2,'approved',false,'basis','[]'::jsonb)),'workbook',jsonb_build_object('fileId',f,'sheet','調査票','questionColumn','B','answerColumn','C','startRow',2,'endRow',4)),0);
 begin perform public.milqa_file_get(b);raise exception 'foreign access';exception when insufficient_privilege then null;end;
 begin insert into milqa_preparation.workspace_files(id,company_id,kind,name,mime,bytes,created_by) values(b,current_setting('milqa.test.b')::uuid,'evidence','x','text/plain',1,current_setting('milqa.test.ma')::uuid);raise exception 'cross company insert accepted';exception when insufficient_privilege then null;end;
 perform public.milqa_file_delete(f);state:=public.milqa_file_forget(f);
 if state#>'{evidence,data,entries,0}' ? 'fileId' then raise exception 'attachment reference retained';end if;
 if state#>'{questionnaire,data}' ? 'workbook' then raise exception 'workbook reference retained';end if;
 if jsonb_array_length(public.milqa_file_list())<>0 then raise exception 'deletion failed';end if;
 perform set_config('milqa.test.file',b::text,true);
 perform public.milqa_file_create(b,'evidence','expired-test.txt','text/plain',20);perform public.milqa_file_ready(b);
 perform public.milqa_workspace_save('evidence',jsonb_build_object('entries',jsonb_build_array(jsonb_build_object('name','expiry fixture','item','','date','2026-12-12T00:00:00Z','fileId',b))),2);
end;$$;
reset role;
update milqa_preparation.workspace_files set created_at=now()-interval '8 days',expires_at=now()-interval '1 day' where id=current_setting('milqa.test.file')::uuid;
set local role authenticated;
do $$begin begin perform public.milqa_file_get(current_setting('milqa.test.file')::uuid);raise exception 'expired visible';exception when no_data_found then null;end;end;$$;
set local role anon;
do $$begin begin perform public.milqa_file_list();raise exception 'anonymous access';exception when insufficient_privilege then null;end;end;$$;
rollback;
