-- 「1 はじめに」：公式の「適用範囲に関する質問事項」（SCS-410AP）の答えを、ワークスペースの scope 欄に保存する。
--   data = {"unit": "corporation"|"division"|"group", "answers": {"1-1": "...", "2": "...", ..., "12": "..."}}
-- 今ある検査関数 workspace_valid は中身を変えずに workspace_valid_base へ名前を変え、
-- 新しい workspace_valid が scope だけ自分で検査して、ほかの欄は今までどおり base に任せる。

alter table milqa_preparation.workspace_sections drop constraint workspace_sections_section_check;
alter table milqa_preparation.workspace_sections add constraint workspace_sections_section_check
  check (section in ('evidence','schedule','training','questionnaire','declaration','regulations','scope'));

alter table milqa_preparation.workspace_sections drop constraint workspace_data_valid;
alter function milqa_preparation.workspace_valid(text, jsonb) rename to workspace_valid_base;

create function milqa_preparation.scope_valid(p_data jsonb)
 returns boolean
 language plpgsql
 immutable
 set search_path to ''
as $function$
declare k text; v jsonb;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or p_data - array['unit','answers'] <> '{}'::jsonb then return false; end if;
 if p_data ? 'unit' and (jsonb_typeof(p_data->'unit') is distinct from 'string' or p_data->>'unit' not in ('corporation','division','group')) then return false; end if;
 if jsonb_typeof(p_data->'answers') is distinct from 'object' then return false; end if;
 for k, v in select * from jsonb_each(p_data->'answers') loop
  if k not in ('1-1','1-2','1-3','2','3','4','5','6','7','8','9','10','11','12')
     or jsonb_typeof(v) is distinct from 'string' or length(v #>> '{}') > 4000 then return false; end if;
 end loop;
 return true;
exception when others then
 return false;
end;$function$;

create function milqa_preparation.workspace_valid(p_section text, p_data jsonb)
 returns boolean
 language plpgsql
 immutable
 set search_path to ''
as $function$
begin
 if p_section = 'scope' then return milqa_preparation.scope_valid(p_data); end if;
 return milqa_preparation.workspace_valid_base(p_section, p_data);
end;$function$;

-- 保存関数（milqa_workspace_save）は呼び出した利用者の権限で動くので、authenticated から呼べる必要がある
revoke all on function milqa_preparation.scope_valid(jsonb) from public, anon;
grant execute on function milqa_preparation.scope_valid(jsonb) to authenticated, service_role;
revoke all on function milqa_preparation.workspace_valid(text, jsonb) from public, anon;
grant execute on function milqa_preparation.workspace_valid(text, jsonb) to authenticated, service_role;

alter table milqa_preparation.workspace_sections add constraint workspace_data_valid
  check (milqa_preparation.workspace_valid(section, data));
