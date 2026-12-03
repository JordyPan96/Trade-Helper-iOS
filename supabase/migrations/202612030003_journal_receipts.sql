drop function public.journal_command(jsonb);

create function public.journal_command(command jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  kind text := command->>'kind';
  trade_id uuid;
  previous_screenshot text;
  receipt jsonb;
begin
  perform 1 from public.journal_accounts where owner=uid for update;
  if public.journal_is_deleting() then raise exception 'Your account is being deleted.'; end if;

  if kind = 'screenshot' then
    select data->>'screenshot' into previous_screenshot from public.journal_trades
      where owner=uid and id=(command->>'id')::uuid;
  end if;

  perform public.journal_apply_command(command);

  receipt := jsonb_build_object('account', (select data from public.journal_accounts where owner=uid));
  if kind in ('strategy','deleteStrategy') then
    receipt := receipt || jsonb_build_object('strategies', (
      select coalesce(jsonb_agg(data order by id), '[]'::jsonb) from public.journal_strategies where owner=uid
    ));
  end if;

  if kind in ('market','deleteMarket','deleteStrategy') then
    receipt := receipt || jsonb_build_object('markets', (
      select coalesce(jsonb_agg(data order by id), '[]'::jsonb) from public.journal_markets where owner=uid
    ));
  end if;

  if kind in ('draft','activate','deleteTrade','condition','advance','filled','close','screenshot') then
    trade_id := coalesce(command->'trade'->>'id', command->>'id')::uuid;
    receipt := receipt || jsonb_build_object(
      'tradeId', trade_id, 'trade', (select data from public.journal_trades where owner=uid and id=trade_id)
    );
  end if;

  if kind = 'screenshot' then
    receipt := receipt || jsonb_build_object('previousScreenshot', previous_screenshot);
  end if;
  return receipt;
end
$$;

revoke execute on function public.journal_command(jsonb) from public,anon;
grant execute on function public.journal_command(jsonb) to authenticated;
