create or replace function milqa_preparation.workspace_valid(p_section text,p_data jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare entry jsonb;begin
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>1000000 then return false;end if;
 if p_section='declaration' then
  if p_data- 'checks'<>'{}' or jsonb_typeof(p_data->'checks') is distinct from 'array' or jsonb_array_length(p_data->'checks')>10 then return false;end if;
  for entry in select value from jsonb_array_elements(p_data->'checks') loop if jsonb_typeof(entry)<>'string' or (entry#>>'{}')!~'^[12]-[0-4]$' then return false;end if;end loop;return true;
 elsif p_section='regulations' then
  if p_data-array['text','results']<>'{}' or jsonb_typeof(p_data->'text') is distinct from 'string' or length(p_data->>'text')>20000 or jsonb_typeof(p_data->'results') is distinct from 'array' or jsonb_array_length(p_data->'results')>184 then return false;end if;
  for entry in select value from jsonb_array_elements(p_data->'results') loop
   if not(entry ?& array['itemId','status','quote','reason','suggestion']) or jsonb_typeof(entry)<>'object' or entry-array['itemId','status','quote','reason','suggestion']<>'{}' or jsonb_typeof(entry->'itemId') is distinct from 'string' or jsonb_typeof(entry->'status') is distinct from 'string' or length(entry->>'itemId') not between 1 and 60 or entry->>'status' not in ('covered','partial','missing') or jsonb_typeof(entry->'quote') is distinct from 'string' or jsonb_typeof(entry->'reason') is distinct from 'string' or jsonb_typeof(entry->'suggestion') is distinct from 'string' or length(entry->>'quote')>4000 or length(entry->>'reason') not between 1 and 3000 or length(entry->>'suggestion')>4000 then return false;end if;
  end loop;return true;
 elsif p_section not in ('evidence','schedule','training','questionnaire') then return false;end if;
 if p_data-'entries'<>'{}' or jsonb_typeof(p_data->'entries') is distinct from 'array' or jsonb_array_length(p_data->'entries')>200 then return false;end if;
 for entry in select value from jsonb_array_elements(p_data->'entries') loop
  if jsonb_typeof(entry)<>'object' then return false;end if;
  if p_section='evidence' then
   if entry-array['name','item','date']<>'{}' or jsonb_typeof(entry->'name') is distinct from 'string' or length(btrim(entry->>'name')) not between 1 and 120 or jsonb_typeof(entry->'item') is distinct from 'string' or length(entry->>'item')>60 or jsonb_typeof(entry->'date') is distinct from 'string' then return false;end if;
   perform (entry->>'date')::timestamptz;
  elsif p_section='questionnaire' then
   if entry-array['question','answer']<>'{}' or jsonb_typeof(entry->'question') is distinct from 'string' or length(btrim(entry->>'question')) not between 1 and 2000 or jsonb_typeof(entry->'answer') is distinct from 'string' or length(entry->>'answer')>4000 then return false;end if;
  else
   if jsonb_typeof(entry->'title') is distinct from 'string' or length(btrim(entry->>'title')) not between 1 and 120 or jsonb_typeof(entry->'done') is distinct from 'boolean' then return false;end if;
   if p_section='schedule' then
    if entry-array['title','date','done']<>'{}' or jsonb_typeof(entry->'date') is distinct from 'string' or entry->>'date'!~'^\d{4}-\d{2}-\d{2}$' then return false;end if;perform (entry->>'date')::date;
   else
    if entry-array['title','person','done']<>'{}' or jsonb_typeof(entry->'person') is distinct from 'string' or length(btrim(entry->>'person')) not between 1 and 80 then return false;end if;
   end if;
  end if;
 end loop;return true;
exception when others then return false;end;$$;
