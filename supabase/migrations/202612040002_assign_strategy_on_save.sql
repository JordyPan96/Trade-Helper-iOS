alter function journal_private.journal_command(jsonb) rename to journal_command_receipt;

create function journal_private.journal_command(command jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare
  uid uuid := auth.uid();
  receipt jsonb;
  market_id uuid;
  strategy_id text;
begin
  receipt := journal_private.journal_command_receipt(command);
  if command->>'kind' <> 'strategy' or command->>'assignToMarket' is null then return receipt; end if;

  market_id := (command->>'assignToMarket')::uuid;
  strategy_id := command->'strategy'->>'id';
  update public.journal_markets set data=jsonb_set(data, '{strategyIds}',
    case when (data->'strategyIds') ? strategy_id then data->'strategyIds'
      else (data->'strategyIds') || jsonb_build_array(strategy_id) end)
    where owner=uid and id=market_id;
  if not found then raise exception 'This market is no longer available.'; end if;

  return receipt || jsonb_build_object('markets', (select jsonb_agg(data order by id) from public.journal_markets where owner=uid));
end
$$;

revoke execute on function journal_private.journal_command(jsonb), journal_private.journal_command_receipt(jsonb) from public, anon, authenticated;

notify pgrst, 'reload schema';
