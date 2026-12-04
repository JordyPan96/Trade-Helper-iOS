create or replace function public.journal_command(command jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  previous_revision bigint;
  next_revision bigint;
  account jsonb;
  receipt jsonb;
  target_id uuid;
  removed_trade jsonb;
  settlement public.journal_balance_events%rowtype;
begin
  select revision, data into previous_revision, account from public.journal_accounts where owner=uid for update;

  if command->>'kind' = 'deleteTrade' and command->>'expected' = 'closed' then
    if account is null then raise exception 'Set up your account first.'; end if;
    if public.journal_is_deleting() then raise exception 'Your account is being deleted.'; end if;

    target_id := (command->>'id')::uuid;
    select * into settlement from public.journal_balance_events e
      where e.owner=uid and e.trade_id=target_id and e.kind='close';

    delete from public.journal_trades t
      where t.owner=uid and t.id=target_id and t.status='closed' returning t.data into removed_trade;
    if removed_trade is null then
      if settlement.id is null or exists (select 1 from public.journal_trades t where t.owner=uid and t.id=target_id) then
        raise exception 'This closed trade is unavailable.';
      end if;
      -- A retry after a successful deletion must never apply the settlement twice.
      return jsonb_build_object('account', account, 'tradeId', target_id, 'trade', null,
        'previousRevision', previous_revision, 'revision', previous_revision);
    end if;

    -- A later manually entered balance or currency change is a new starting point.
    if settlement.currency = account->>'currency' and not exists (
      select 1 from public.journal_balance_events e where e.owner=uid and e.kind='adjustment' and e.id>settlement.id
    ) then
      account := jsonb_set(account, '{balance}', to_jsonb(((account->>'balance')::numeric - settlement.delta)::text));
      update public.journal_accounts set data=account where owner=uid;
    end if;

    receipt := jsonb_build_object('account', account, 'tradeId', target_id, 'trade', null,
      'previousScreenshot', removed_trade->>'screenshot');
  else
    receipt := journal_private.journal_command(command);
  end if;

  update public.journal_accounts set revision=revision+1 where owner=uid returning revision into next_revision;
  return receipt || jsonb_build_object('previousRevision', previous_revision, 'revision', next_revision);
end
$$;

notify pgrst, 'reload schema';
