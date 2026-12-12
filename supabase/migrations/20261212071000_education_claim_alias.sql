create or replace function milqa_education.claim_due() returns jsonb language plpgsql security definer set search_path='' as $$
declare s record;result jsonb;begin
 perform pg_advisory_xact_lock(487001,81);
 for s in select * from milqa_education.settings where enabled and automatic and next_cycle_at<=now() for update skip locked loop
  if exists(select 1 from milqa_education.people p join milqa.members m on m.id=p.member_id where p.company_id=s.company_id and p.active and p.consent and m.active) and (select count(*) from milqa_education.materials where kind='quiz' and published)>=30 and exists(select 1 from milqa_education.materials where kind='phishing' and published) then
   perform milqa_education.schedule(s.company_id,'quiz',s.window_days,null);
   if exists(select 1 from milqa_education.people p join milqa.members m on m.id=p.member_id where p.company_id=s.company_id and p.active and p.consent and m.active and m.role<>'owner') then
    perform milqa_education.schedule(s.company_id,'phishing',s.window_days,null);
   end if;
   update milqa_education.settings set next_cycle_at=now()+interval '3 months' where company_id=s.company_id;
  end if;
 end loop;
 -- Never retry after the provider's 24-hour idempotency window has elapsed.
 update milqa_education.deliveries set status='uncertain',error_code='delivery_confirmation_required' where status='sending' and first_attempt_at<now()-interval '23 hours';
 with due as(select d.id from milqa_education.deliveries d join milqa_education.people p on p.id=d.person_id join milqa_education.settings cfg on cfg.company_id=d.company_id where cfg.enabled and p.active and p.consent and p.member_id is not null and exists(select 1 from milqa.members m where m.id=p.member_id and m.active) and d.scheduled_at<=now() and (d.status='pending' or (d.status='sending' and d.claimed_at<now()-interval '20 minutes' and d.first_attempt_at>now()-interval '23 hours')) and d.attempts<5 order by d.scheduled_at limit 40 for update of d skip locked),updated as(update milqa_education.deliveries d set status='sending',claimed_at=now(),first_attempt_at=coalesce(first_attempt_at,now()),attempts=attempts+1 from due where d.id=due.id returning d.*)
 select coalesce(jsonb_agg(jsonb_build_object('id',d.id,'email',p.email,'name',p.name,'kind',c.kind,'subject',d.subject,'body',d.body)),'[]'::jsonb) into result from updated d join milqa_education.people p on p.id=d.person_id join milqa_education.campaigns c on c.id=d.campaign_id;
 return result;end;$$;
notify pgrst,'reload schema';
