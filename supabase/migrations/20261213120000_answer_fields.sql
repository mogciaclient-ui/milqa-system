-- ★3・★4の回答を公式（SCS-410 自己評価等ガイド）の形に合わせる。
--  ・選択肢：できている(done=適合) / まだ(todo=不適合) / うちは関係ない(na=対象外) / わからない(unknown=保留)
--    ★1・★2（SECURITY ACTION 自社診断）は公式に「一部実施」があるので、今までどおり partial を使える。
--  ・回答欄：アセスメントシートの「質問事項」への答えを details に持つ。
--      {"texts":[質問ごとの答え], "frequency":"実施頻度", "lastDate":"YYYY-MM-DD", "reason":"対象外の理由"}
--  ・★3・★4で「一部できている」だった回答は「まだ」に変え、note に元の回答を残す。

begin;

alter table milqa_preparation.answers
  add column details jsonb not null default '{}'::jsonb,
  add column note text;

alter table milqa_preparation.answers drop constraint answers_status_check;
alter table milqa_preparation.answers add constraint answers_status_check
  check (status = any (array['done','partial','todo','unknown','na']));

update milqa_preparation.answers a
   set status = 'todo',
       note = '前に「一部できている」と答えた項目です。今の状況を確かめて、答え直してください。',
       updated_at = clock_timestamp()
  from milqa_preparation.items i
 where i.id = a.item_id and i.level >= 3 and a.status = 'partial';

create or replace function milqa_preparation.valid_details(p_details jsonb, p_level smallint, p_status text)
 returns boolean
 language plpgsql
 immutable
 set search_path to ''
as $function$
declare k text; v jsonb;
begin
 if p_details is null or jsonb_typeof(p_details) <> 'object' then return false; end if;
 if p_level < 3 then return p_details = '{}'::jsonb; end if;
 for k, v in select * from jsonb_each(p_details) loop
  if k = 'texts' then
   if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 4 then return false; end if;
   if exists(select 1 from jsonb_array_elements(v) e where jsonb_typeof(e) <> 'string' or length(e #>> '{}') > 2000) then return false; end if;
  elsif k = 'frequency' then
   if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 100 then return false; end if;
  elsif k = 'lastDate' then
   if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
   perform (v #>> '{}')::date;
  elsif k = 'reason' then
   if jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 1000 then return false; end if;
  else
   return false;
  end if;
 end loop;
 if p_status = 'na' and coalesce(btrim(p_details ->> 'reason'), '') = '' then return false; end if;
 return true;
exception when others then
 return false;
end;$function$;

-- milqa_prepare_answer は呼び出した利用者の権限で動くので、検査関数も authenticated から呼べる必要がある（中身は入力の形を調べるだけ）
revoke all on function milqa_preparation.valid_details(jsonb, smallint, text) from public, anon;
grant execute on function milqa_preparation.valid_details(jsonb, smallint, text) to authenticated, service_role;

drop function public.milqa_prepare_answer(text, text, timestamp with time zone);

create or replace function public.milqa_prepare_answer(p_item text, p_status text, p_details jsonb, p_expected timestamp with time zone)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare company uuid:=milqa_preparation.company();a milqa_preparation.assessments;previous timestamptz;lvl smallint;
begin
 perform pg_advisory_xact_lock(hashtextextended(company::text,71));
 select * into a from milqa_preparation.assessments where company_id=company;
 select level into lvl from milqa_preparation.items where id=p_item and ((a.target in (1,2) and level=a.target) or (a.target in (3,4) and level between 3 and a.target));
 if lvl is null then raise exception 'Invalid item' using errcode='22023';end if;
 if p_status is not null and not (
   (lvl < 3 and p_status in ('done','partial','todo','unknown')) or
   (lvl >= 3 and p_status in ('done','todo','na','unknown'))
 ) then raise exception 'Invalid answer' using errcode='22023';end if;
 if p_status is not null and not milqa_preparation.valid_details(coalesce(p_details,'{}'::jsonb), lvl, p_status) then raise exception 'Invalid answer details' using errcode='22023';end if;
 select updated_at into previous from milqa_preparation.answers where company_id=company and item_id=p_item;
 if previous is distinct from p_expected then raise serialization_failure;end if;
 if p_status is null then delete from milqa_preparation.answers where company_id=company and item_id=p_item;
 else insert into milqa_preparation.answers(company_id,assessment_id,item_id,status,details,note,updated_by)
   values(company,a.id,p_item,p_status,coalesce(p_details,'{}'::jsonb),null,milqa_private.current_member(company))
   on conflict(company_id,item_id) do update set status=excluded.status,details=excluded.details,note=null,updated_by=excluded.updated_by,updated_at=clock_timestamp();end if;
 return public.milqa_prepare_read();
end;$function$;

revoke all on function public.milqa_prepare_answer(text, text, jsonb, timestamp with time zone) from public, anon, authenticated, service_role;
grant execute on function public.milqa_prepare_answer(text, text, jsonb, timestamp with time zone) to authenticated;
grant execute on function public.milqa_prepare_answer(text, text, jsonb, timestamp with time zone) to service_role;

create or replace function public.milqa_prepare_read()
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare company uuid:=milqa_preparation.company();a milqa_preparation.assessments;
begin
 select * into a from milqa_preparation.assessments where company_id=company;
 if a.id is null then insert into milqa_preparation.assessments(company_id) values(company) on conflict do nothing;select * into a from milqa_preparation.assessments where company_id=company;end if;
 return jsonb_build_object('assessmentId',a.id,'target',a.target,'revision',a.revision,'canEdit',true,
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'level',level,'category',category,'title',title,'description',description) order by position) from milqa_preparation.items where (a.target in (1,2) and level=a.target) or (a.target in (3,4) and level between 3 and a.target)),'[]'::jsonb),
 'answers',coalesce((select jsonb_agg(jsonb_build_object('itemId',item_id,'status',status,'details',details,'note',note,'updatedAt',updated_at)) from milqa_preparation.answers where company_id=company),'[]'::jsonb),
 'documents',coalesce((select jsonb_agg(jsonb_build_object('id',id,'kind',kind,'status',status,'createdAt',created_at,'expiresAt',expires_at,'deletedAt',deleted_at) order by created_at desc) from milqa_preparation.document_jobs where company_id=company and expires_at>clock_timestamp()),'[]'::jsonb));
end;$function$;

commit;
