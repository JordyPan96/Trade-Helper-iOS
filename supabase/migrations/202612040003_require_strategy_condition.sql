create function journal_private.require_strategy_condition() returns trigger
language plpgsql set search_path = '' as $$
begin
  if jsonb_typeof(new.data->'conditions') is distinct from 'array' or new.data->'conditions' = '[]'::jsonb then
    raise exception 'Add at least one condition to save this strategy.';
  end if;
  return new;
end
$$;

revoke execute on function journal_private.require_strategy_condition() from public, anon, authenticated;

-- Existing empty strategies stay readable and can be repaired in the editor.
create trigger require_strategy_condition before insert or update of data on public.journal_strategies
  for each row execute function journal_private.require_strategy_condition();
