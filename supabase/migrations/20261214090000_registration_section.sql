-- 「5 確認・宣言」：★3・★4の宣言・登録の記録を、ワークスペースの registration 欄に保存する。
--   data = {"records": [{"target":3,"reviewer":"…","reviewerOrg":"…","reviewedOn":"2027-01-20",
--            "declarerTitle":"代表取締役","declarer":"…","declaredOn":"2027-01-25",
--            "registeredOn":"2027-02-10","sha256":"<小文字16進64桁>","fileName":"…pdf"}]}
-- PDF本体は保存しない（会社で保管する）。照合に使うハッシュ値と日付・氏名だけを残す。
-- workspace_valid は registration だけ自分で検査し、ほかの欄は今までどおりに任せる。

alter table milqa_preparation.workspace_sections drop constraint workspace_sections_section_check;
alter table milqa_preparation.workspace_sections add constraint workspace_sections_section_check
  check (section in ('evidence','schedule','training','questionnaire','declaration','regulations','scope','registration'));

create function milqa_preparation.registration_valid(p_data jsonb)
 returns boolean
 language plpgsql
 immutable
 set search_path to ''
as $function$
declare r jsonb; k text; d text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or p_data - 'records' <> '{}'::jsonb
    or jsonb_typeof(p_data->'records') is distinct from 'array'
    or jsonb_array_length(p_data->'records') > 20 then return false; end if;
 for r in select * from jsonb_array_elements(p_data->'records') loop
  if jsonb_typeof(r) is distinct from 'object'
     or r - array['target','reviewer','reviewerOrg','reviewedOn','declarerTitle','declarer','declaredOn','registeredOn','sha256','fileName'] <> '{}'::jsonb
  then return false; end if;
  if jsonb_typeof(r->'target') is distinct from 'number' or (r->>'target') not in ('3','4') then return false; end if;
  foreach k in array array['reviewer','declarerTitle','declarer'] loop
   if jsonb_typeof(r->k) is distinct from 'string' or length(btrim(r->>k)) = 0 or length(r->>k) > 80 then return false; end if;
  end loop;
  if r ? 'reviewerOrg' and (jsonb_typeof(r->'reviewerOrg') is distinct from 'string' or length(r->>'reviewerOrg') > 120) then return false; end if;
  if r ? 'fileName' and (jsonb_typeof(r->'fileName') is distinct from 'string' or length(r->>'fileName') > 200) then return false; end if;
  if jsonb_typeof(r->'sha256') is distinct from 'string' or (r->>'sha256') !~ '^[0-9a-f]{64}$' then return false; end if;
  foreach k in array array['reviewedOn','declaredOn','registeredOn'] loop
   if k = 'registeredOn' and not r ? k then continue; end if;
   if jsonb_typeof(r->k) is distinct from 'string' then return false; end if;
   d := r->>k;
   if d !~ '^\d{4}-\d{2}-\d{2}$' or (d::date)::text <> d or d < '2000-01-01' or d > '2099-12-31' then return false; end if;
  end loop;
 end loop;
 return true;
exception when others then
 return false;
end;$function$;

create or replace function milqa_preparation.workspace_valid(p_section text, p_data jsonb)
 returns boolean
 language plpgsql
 immutable
 set search_path to ''
as $function$
begin
 if p_section = 'scope' then return milqa_preparation.scope_valid(p_data); end if;
 if p_section = 'registration' then return milqa_preparation.registration_valid(p_data); end if;
 return milqa_preparation.workspace_valid_base(p_section, p_data);
end;$function$;

-- 保存関数は呼び出した利用者の権限で動くので、authenticated から呼べる必要がある
revoke all on function milqa_preparation.registration_valid(jsonb) from public, anon;
grant execute on function milqa_preparation.registration_valid(jsonb) to authenticated, service_role;
