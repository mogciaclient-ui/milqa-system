create or replace function milqa_education.schedule(p_company uuid,p_kind text,p_days integer,p_actor uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare campaign uuid; person record; material milqa_education.materials%rowtype; pass integer;
begin
 if p_kind not in ('phishing','quiz') or p_days not between 0 and 30 then raise invalid_parameter_value;end if;
 select pass_percent into pass from milqa_education.settings where company_id=p_company and enabled;
 if pass is null then raise insufficient_privilege;end if;
 if p_kind='quiz' and (select count(*) from milqa_education.materials where kind='quiz' and published)<30 then raise exception using errcode='22023',message='At least 30 published questions required';end if;
 if p_kind='phishing' and not exists(select 1 from milqa_education.materials where kind='phishing' and published) then raise invalid_parameter_value;end if;
 insert into milqa_education.campaigns(company_id,kind,title,pass_percent,created_by) values(p_company,p_kind,case when p_kind='quiz' then '定期セキュリティクイズ' else 'メール訓練' end,pass,p_actor) returning id into campaign;
 for person in select * from milqa_education.people where company_id=p_company and active and consent and member_id is not null and exists(select 1 from milqa.members m where m.id=member_id and m.active and (p_kind='quiz' or m.role<>'owner')) loop
  if p_kind='phishing' then select * into material from milqa_education.materials where kind='phishing' and published order by random() limit 1;end if;
  insert into milqa_education.deliveries(company_id,person_id,campaign_id,material_id,subject,body,explanation,scheduled_at)
  values(p_company,person.id,campaign,case when p_kind='phishing' then material.id else null end,case when p_kind='quiz' then 'milqa. セキュリティクイズのご案内' else material.title end,case when p_kind='quiz' then 'セキュリティクイズ（○×30問）を受験してください。回答後に解説を確認できます。' else material.body end,case when p_kind='quiz' then '' else material.explanation end,clock_timestamp()+random()*p_days*interval '1 day');
 end loop;
 if not exists(select 1 from milqa_education.deliveries where campaign_id=campaign) then raise invalid_parameter_value;end if;
 return campaign;
end;$$;

create or replace function milqa_education.claim_due() returns jsonb language plpgsql security definer set search_path='' as $$
declare s record;result jsonb;begin
 perform pg_advisory_xact_lock(487001,81);
 for s in select * from milqa_education.settings where enabled and automatic and next_cycle_at<=now() for update skip locked loop
  if exists(select 1 from milqa_education.people where company_id=s.company_id and active and consent and member_id is not null) and (select count(*) from milqa_education.materials where kind='quiz' and published)>=30 and exists(select 1 from milqa_education.materials where kind='phishing' and published) then
   perform milqa_education.schedule(s.company_id,'quiz',s.window_days,null);perform milqa_education.schedule(s.company_id,'phishing',s.window_days,null);
   update milqa_education.settings set next_cycle_at=now()+interval '3 months' where company_id=s.company_id;
  end if;
 end loop;
 -- Never retry after the provider's 24-hour idempotency window has elapsed.
 update milqa_education.deliveries set status='uncertain',error_code='delivery_confirmation_required' where status='sending' and first_attempt_at<now()-interval '23 hours';
 with due as(select d.id from milqa_education.deliveries d join milqa_education.people p on p.id=d.person_id join milqa_education.settings s on s.company_id=d.company_id where s.enabled and p.active and p.consent and p.member_id is not null and exists(select 1 from milqa.members m where m.id=p.member_id and m.active) and d.scheduled_at<=now() and (d.status='pending' or (d.status='sending' and d.claimed_at<now()-interval '20 minutes' and d.first_attempt_at>now()-interval '23 hours')) and d.attempts<5 order by d.scheduled_at limit 40 for update of d skip locked),updated as(update milqa_education.deliveries d set status='sending',claimed_at=now(),first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1 from due where d.id=due.id returning d.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'email',p.email,'name',p.name,'kind',c.kind,'subject',d.subject,'body',d.body)),'[]'::jsonb) into result from updated d join milqa_education.people p on p.id=d.person_id join milqa_education.campaigns c on c.id=d.campaign_id;
 return result;end;$$;
notify pgrst,'reload schema';
