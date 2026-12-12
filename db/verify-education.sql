begin;
do $$
declare a uuid:=gen_random_uuid();b uuid:=gen_random_uuid();ma uuid:=gen_random_uuid();mb uuid:=gen_random_uuid();employee uuid:=gen_random_uuid();subject text:='education-fixture-'||gen_random_uuid();stamp bigint:=extract(epoch from now())::bigint;
begin
 insert into milqa.companies(id,name) values(a,'education fixture A'),(b,'education fixture B');
 insert into milqa.members(id,company_id,external_issuer,external_subject,display_name,role) values(ma,a,'https://www.kagimo.app',subject,'fixture owner','owner'),(mb,b,'https://www.kagimo.app',subject||'-b','fixture owner','owner'),(employee,a,'https://www.kagimo.app',subject||'-employee','fixture employee','editor');
 insert into milqa_private.company_identities(company_id,issuer,client_id,external_org_id) values(a,'https://www.kagimo.app','milqa',a::text),(b,'https://www.kagimo.app','milqa',b::text);
 insert into milqa_education.settings(company_id,enabled) values(a,true),(b,true);
 insert into milqa_education.people(company_id,member_id,name,email,active,consent) values(a,employee,'fixture employee','education-fixture@example.invalid',true,true);
 perform set_config('milqa.test.company',a::text,true);perform set_config('milqa.test.other',b::text,true);perform set_config('milqa.test.owner',ma::text,true);perform set_config('milqa.test.employee',employee::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('iss','https://www.kagimo.app','aud','milqa','role','authenticated','sub',subject,'auth_time',stamp,'exp',stamp+1800,'milqa',jsonb_build_object('client_id','milqa','version',1,'assurance',jsonb_build_object('auth_time',stamp,'acr','urn:kagimo:acr:webauthn-uv','amr',jsonb_build_array('webauthn','user_verification')),'organizations',jsonb_build_array(jsonb_build_object('id',a::text,'role','owner'))))::text,true);
 perform set_config('milqa.test.owner_claims',current_setting('request.jwt.claims'),true);
end;$$;
set local role authenticated;
do $$declare s jsonb;begin
 s:=public.milqa_education('read');if not(s->>'manager')::boolean or (s->>'operator')::boolean then raise exception 'owner/operator role isolation failed';end if;
 begin perform public.milqa_education('contract',jsonb_build_object('companyId',current_setting('milqa.test.other'),'enabled',true));raise exception 'tenant owner gained platform permissions';exception when insufficient_privilege then null;end;
 begin perform public.milqa_education('operator_campaign',jsonb_build_object('companyId',current_setting('milqa.test.other'),'kind','quiz','windowDays',0));raise exception 'company owner scheduled another company';exception when insufficient_privilege then null;end;
 s:=public.milqa_education('campaign','{"kind":"quiz","windowDays":0}');
 if jsonb_array_length(s->'deliveries')<>1 then raise exception 'campaign not created';end if;
 perform set_config('milqa.test.delivery',s#>>'{deliveries,0,id}',true);
end;$$;
reset role;
update milqa_education.deliveries set status='sent',sent_at=now() where id=current_setting('milqa.test.delivery')::uuid and company_id=current_setting('milqa.test.company')::uuid;
select set_config('request.jwt.claims',jsonb_set(jsonb_set(current_setting('request.jwt.claims')::jsonb,'{sub}',to_jsonb((current_setting('request.jwt.claims')::jsonb->>'sub')||'-employee')),'{milqa,organizations,0,role}','"editor"')::text,true);
set local role authenticated;
do $$declare s jsonb;begin
 s:=public.milqa_education('read');if (s->>'manager')::boolean or jsonb_array_length(s->'people')<>0 or jsonb_array_length(s->'materials')<>0 or jsonb_array_length(s->'companies')<>0 then raise exception 'employee visibility leak';end if;
 begin perform public.milqa_education('person','{"name":"intruder","email":"a@example.invalid","consent":true}');raise exception 'employee created users';exception when insufficient_privilege then null;end;
 s:=public.milqa_education('start',jsonb_build_object('id',current_setting('milqa.test.delivery')));
 if jsonb_array_length(s#>'{attempts,0,questions}')<>30 or s#>'{attempts,0,questions,0}' ? 'correct' or s#>'{attempts,0,questions,0}' ? 'explanation' then raise exception 'answer key disclosed before submission';end if;
 perform set_config('milqa.test.attempt',s#>>'{attempts,0,id}',true);
 s:=public.milqa_education('draft',jsonb_build_object('id',current_setting('milqa.test.attempt'),'answers','[true,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]'::jsonb));
 if s#>'{attempts,0,answers,0}'<>'true'::jsonb or s#>'{attempts,0,answers,1}'<>'null'::jsonb then raise exception 'partial answers did not persist';end if;
 s:=public.milqa_education('start',jsonb_build_object('id',current_setting('milqa.test.delivery')));if s#>>'{attempts,0,id}'<>current_setting('milqa.test.attempt') then raise exception 'resume created a new attempt';end if;
end;$$;
reset role;
do $$declare answers jsonb;begin
 select jsonb_agg(q->'correct' order by n) into answers from milqa_education.attempts a,jsonb_array_elements(a.questions)with ordinality q(q,n) where a.id=current_setting('milqa.test.attempt')::uuid and a.company_id=current_setting('milqa.test.company')::uuid;
 perform set_config('milqa.test.answers',answers::text,true);
end;$$;
set local role authenticated;
do $$declare s jsonb;begin
 s:=public.milqa_education('submit',jsonb_build_object('id',current_setting('milqa.test.attempt'),'answers',current_setting('milqa.test.answers')::jsonb));
 if s#>>'{attempts,0,score}'<>'30' or s#>>'{attempts,0,passed}'<>'true' then raise exception 'server grading failed';end if;
 begin perform public.milqa_education('submit',jsonb_build_object('id',current_setting('milqa.test.attempt'),'answers',current_setting('milqa.test.answers')::jsonb));raise exception 'resubmission accepted';exception when insufficient_privilege then null;end;
end;$$;
reset role;
-- A simulated, explicitly scoped training incident verifies DB enforcement and recovery.
insert into milqa_education.incidents(company_id,delivery_id,person_id) select company_id,id,person_id from milqa_education.deliveries where id=current_setting('milqa.test.delivery')::uuid and company_id=current_setting('milqa.test.company')::uuid;
set local role authenticated;
do $$begin
 if not(public.milqa_education('identity')->>'blocked')::boolean then raise exception 'incident did not restrict employee';end if;
 begin perform public.milqa_prepare_read();raise exception 'restricted employee accessed preparation';exception when insufficient_privilege then null;end;
 begin perform public.milqa_education('acknowledge',jsonb_build_object('id',(public.milqa_education('read')#>>'{incidents,0,id}')));raise exception 'employee unlocked self';exception when insufficient_privilege then null;end;
end;$$;
select set_config('request.jwt.claims',current_setting('milqa.test.owner_claims'),true);
do $$declare s jsonb;begin
 s:=public.milqa_education('read');perform public.milqa_education('acknowledge',jsonb_build_object('id',s#>>'{incidents,0,id}'));
end;$$;
reset role;
do $$begin if exists(select 1 from milqa_education.incidents where company_id=current_setting('milqa.test.company')::uuid and acknowledged_at is null) then raise exception 'manager acknowledgement failed';end if;end;$$;
reset role;
-- Another company's real fixture IDs must confer no access.
do $$declare c uuid; d uuid;begin
 insert into milqa_education.people(company_id,member_id,name,email,active,consent) select company_id,id,'fixture B owner','education-fixture-b@example.invalid',true,true from milqa.members where company_id=current_setting('milqa.test.other')::uuid and role='owner';
 c:=milqa_education.schedule(current_setting('milqa.test.other')::uuid,'quiz',0,null);
 select id into d from milqa_education.deliveries where campaign_id=c;
 update milqa_education.deliveries set status='sent',sent_at=now() where id=d;
 perform set_config('milqa.test.foreign_delivery',d::text,true);
end;$$;
set local role authenticated;
do $$begin
 begin perform public.milqa_education('start',jsonb_build_object('id',current_setting('milqa.test.foreign_delivery')));raise exception 'foreign delivery accepted';exception when insufficient_privilege then null;end;
end;$$;
reset role;
-- A sole owner can receive quizzes; quarterly processing must not attempt an owner phishing delivery.
do $$declare cid uuid:=current_setting('milqa.test.other')::uuid; n integer;begin
 select count(*) into n from milqa_education.campaigns where company_id=cid and kind='quiz';
 update milqa_education.settings set automatic=true,next_cycle_at=now()-interval '1 day' where company_id=cid;
 perform milqa_education.claim_due();
 if (select count(*) from milqa_education.campaigns where company_id=cid and kind='quiz')<>n+1 or exists(select 1 from milqa_education.campaigns where company_id=cid and kind='phishing') then raise exception 'owner-only quarterly cycle failed';end if;
end;$$;
set local role anon;
do $$begin begin perform public.milqa_education('read');raise exception 'anonymous access accepted';exception when insufficient_privilege then null;end;end;$$;
rollback;
