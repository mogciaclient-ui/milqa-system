-- 「書類をつくる」：★3の「必要な書類」ごとの下書きを作れるように、書類の種類を増やす。
--   もとからある policy / procedure / consultation に、13種類（roles, contacts, …, incident）を足す。
--   作成関数 milqa_prepare_document_create は、種類の一覧だけを変える（ほかの処理は今までと同じ）。

alter table milqa_preparation.document_jobs drop constraint document_jobs_kind_check;
alter table milqa_preparation.document_jobs add constraint document_jobs_kind_check
  check (kind in ('policy','procedure','consultation',
                  'roles','contacts','confidentiality','partners','devices','cloud','information',
                  'access','password','training','backup','network','incident'));

create or replace function public.milqa_prepare_document_create(p_id uuid, p_kind text)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare company uuid:=milqa_preparation.company();begin
 if p_id is null or p_kind is null or p_kind not in ('policy','procedure','consultation',
    'roles','contacts','confidentiality','partners','devices','cloud','information',
    'access','password','training','backup','network','incident')
 then raise exception 'Invalid document' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(company::text,71));
 if (select count(*) from milqa_preparation.document_jobs where company_id=company and created_at>now()-interval '1 hour')>=10 then raise program_limit_exceeded;end if;
 insert into milqa_preparation.document_jobs(id,company_id,kind,created_by) values(p_id,company,p_kind,milqa_private.current_member(company));
 return public.milqa_prepare_document_get(p_id);
end;$function$;
