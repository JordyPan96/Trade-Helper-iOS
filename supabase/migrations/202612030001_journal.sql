create schema if not exists journal_private;

create table public.journal_accounts (
  owner uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null
);
create table public.journal_strategies (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  data jsonb not null,
  primary key (owner, id)
);
create table public.journal_markets (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  data jsonb not null,
  primary key (owner, id)
);
create unique index journal_market_symbol on public.journal_markets (owner, (data->>'symbol'));
create table public.journal_trades (
  owner uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  status text not null check (status in ('draft','idea','conditions_met','order_placed','in_trade','closed')),
  closed_at timestamptz,
  data jsonb not null,
  primary key (owner, id),
  check ((status = 'closed') = (closed_at is not null))
);
create index journal_trade_state on public.journal_trades (owner, status, closed_at desc);
create table public.journal_balance_events (
  owner uuid not null references auth.users(id) on delete cascade,
  id bigint generated always as identity primary key,
  trade_id uuid,
  currency text not null,
  delta numeric not null,
  kind text not null check (kind in ('adjustment','close')),
  created_at timestamptz not null default now(),
  unique (owner, trade_id)
);
create table public.journal_usd_rates (
  code text not null check (code ~ '^[A-Z]{3}$'),
  date date not null,
  rate numeric not null check (rate > 0),
  primary key (code,date)
);

alter table public.journal_accounts enable row level security;
alter table public.journal_strategies enable row level security;
alter table public.journal_markets enable row level security;
alter table public.journal_trades enable row level security;
alter table public.journal_balance_events enable row level security;
alter table public.journal_usd_rates enable row level security;

revoke all on public.journal_accounts, public.journal_strategies, public.journal_markets,
  public.journal_trades, public.journal_balance_events, public.journal_usd_rates from public, anon, authenticated;
grant select on public.journal_accounts, public.journal_strategies, public.journal_markets, public.journal_trades to authenticated;
grant select, insert, update on public.journal_usd_rates to service_role;

create policy own_account on public.journal_accounts for select to authenticated using (owner = (select auth.uid()));
create policy own_strategies on public.journal_strategies for select to authenticated using (owner = (select auth.uid()));
create policy own_markets on public.journal_markets for select to authenticated using (owner = (select auth.uid()));
create policy own_trades on public.journal_trades for select to authenticated using (owner = (select auth.uid()));
create policy own_balance_events on public.journal_balance_events for select to authenticated using (owner = (select auth.uid()));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('trade-screenshots','trade-screenshots',false,6291456,array['image/png','image/jpeg','image/heic','image/heif','image/webp'])
on conflict (id) do nothing;
create policy trade_screenshot_read on storage.objects for select to authenticated
using (bucket_id = 'trade-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy trade_screenshot_delete on storage.objects for delete to authenticated
using (bucket_id = 'trade-screenshots' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy trade_screenshot_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'trade-screenshots'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and exists (select 1 from public.journal_trades t where t.owner = (select auth.uid())
    and t.id::text = (storage.foldername(name))[2] and t.status = 'closed')
);

create function journal_private.number(value text) returns numeric
language sql immutable set search_path = '' as $$
  select case when length(btrim(value)) <= 36 and btrim(value) ~ '^-?([0-9]+(\.[0-9]*)?|\.[0-9]+)$'
    then btrim(value)::numeric end
$$;

create function public.initialize_journal(zone text, full_name text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); valid_zone text;
begin
  if uid is null then raise exception 'Sign in to access your journal.'; end if;
  select name into valid_zone from pg_catalog.pg_timezone_names where name = zone limit 1;
  insert into public.journal_accounts(owner,data) values (uid,jsonb_build_object(
    'currency','AUD','balance',null,'timezone',coalesce(valid_zone,'UTC'),
    'risk',jsonb_build_object('mode','percentage','value','1.5'),'lotStep','0.01','monthlyLimit',5,
    'lossFactor','100','winFactor','100','name',left(coalesce(full_name,''),80),'phone',''))
  on conflict do nothing;
end
$$;

create function journal_private.rate(from_code text, to_code text) returns jsonb
language plpgsql stable set search_path = '' as $$
declare out jsonb;
begin
  if from_code is null or to_code is null then return null; end if;
  if from_code = to_code then return null; end if;
  if from_code = 'USD' then
    select jsonb_build_object('rate',r.rate::text,'date',r.date) into out from public.journal_usd_rates r where code=to_code order by date desc limit 1;
  elsif to_code = 'USD' then
    select jsonb_build_object('rate',round(1/r.rate,18)::text,'date',r.date) into out from public.journal_usd_rates r where code=from_code order by date desc limit 1;
  else
    select jsonb_build_object('rate',round(b.rate/a.rate,18)::text,'date',a.date) into out
      from public.journal_usd_rates a join public.journal_usd_rates b using(date)
      where a.code=from_code and b.code=to_code order by a.date desc limit 1;
  end if;
  return out;
end
$$;

create function journal_private.fixed_conversion(risk jsonb, account jsonb) returns numeric
language sql stable set search_path = '' as $$
  select case when coalesce(risk->>'currency',account->>'currency')=account->>'currency' then 1
    when risk->>'currency' ~ '^[A-Z]{3}$' then journal_private.number(journal_private.rate(risk->>'currency',account->>'currency')->>'rate') end
$$;

create function journal_private.risk_valid(risk jsonb, account jsonb) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(
    journal_private.number(risk->>'value') > 0 and case risk->>'mode'
      when 'percentage' then journal_private.number(risk->>'value') <= 5
      when 'fixed' then journal_private.number(risk->>'value')*journal_private.fixed_conversion(risk,account) <= journal_private.number(account->>'balance') * .05
        and trunc(journal_private.number(risk->>'value'),2) = journal_private.number(risk->>'value')
      else false end, false)
$$;

create function public.journal_fx(from_code text, to_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is not null then journal_private.rate(from_code,to_code) end
$$;

create function public.journal_command(command jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); kind text := command->>'kind'; trade_id uuid; record_id uuid;
  account jsonb; patch jsonb; old_account jsonb;
  item jsonb; old_item jsonb; current_status text; next_status text;
  strategy jsonb; market jsonb; input jsonb; condition jsonb; answer jsonb; option jsonb; risk jsonb; estimate jsonb; fx jsonb;
  active_count integer; draft_count integer; monthly_losses integer; last_pnl numeric;
  tz text; currency text; now_local date; close_time timestamptz;
  entry numeric; stop numeric; target numeric; distance numeric; filled numeric; exit_price numeric; pnl numeric; balance numeric;
  amount numeric; step numeric; units numeric; conversion numeric; lots numeric; multiple numeric; ratio numeric;
  factor numeric; direction integer; below_min boolean := false;
begin
  if uid is null then raise exception 'Sign in to access your journal.'; end if;
  select data into account from public.journal_accounts where owner=uid for update;
  if account is null then raise exception 'Set up your account first.'; end if;
  tz := account->>'timezone';
  currency := account->>'currency';
  balance := journal_private.number(account->>'balance');
  now_local := (now() at time zone tz)::date;
  if kind in ('account','draft','activate','advance') then
    select count(*) filter (where status not in ('closed','draft')),count(*) filter (where status='draft')
      into active_count,draft_count from public.journal_trades where owner=uid;
  end if;
  if kind in ('activate','advance') then
    select count(*) filter (where journal_private.number(data->>'pnl')<0),
      (array_agg(journal_private.number(data->>'pnl') order by closed_at desc,id desc))[1]
      into monthly_losses,last_pnl from public.journal_trades where owner=uid and status='closed'
      and closed_at >= (date_trunc('month',now() at time zone tz) at time zone tz) and closed_at<=now();
  end if;

  if kind = 'account' then
    patch := command->'patch';
    if jsonb_typeof(patch) <> 'object' or patch - array['currency','balance','risk','lotStep','monthlyLimit','lossFactor','winFactor','name','phone'] <> '{}'::jsonb then
      raise exception 'Invalid account settings.';
    end if;
    old_account := account;
    account := account || patch;
    if (account->>'currency' ~ '^[A-Z]{3}$') is not true or
      coalesce(length(account->>'name'),81)>80 or coalesce(length(account->>'phone'),51)>50 or
      (journal_private.number(account->>'lotStep') between 0.000001 and 100) is not true or
      (journal_private.number(account->>'monthlyLimit') >= 1 and account->>'monthlyLimit' ~ '^[0-9]{1,9}$') is not true or
      (journal_private.number(account->>'lossFactor') > 0) is not true or (journal_private.number(account->>'winFactor') > 0) is not true then
      raise exception 'Check your account settings.';
    end if;
    if account->>'currency' <> currency and account->'risk'->>'mode'='fixed' and account->'risk'->>'currency' is null then
      account := jsonb_set(account,'{risk,currency}',to_jsonb(currency));
    end if;
    if (patch ? 'risk') and not journal_private.risk_valid(account->'risk', account) then
      raise exception 'Risk must be positive and within 5%% of the balance.';
    end if;
    if account->>'currency' <> currency and (active_count > 0 or not (patch ? 'balance')) then
      raise exception 'Finish your active trades and enter a balance before changing currency.';
    end if;
    if patch ? 'balance' then
      amount := journal_private.number(account->>'balance');
      if (amount >= 0 and trunc(amount,2)=amount) is not true then raise exception 'Enter a valid balance.'; end if;
      insert into public.journal_balance_events(owner,currency,delta,kind) values (
        uid,account->>'currency',amount-case when account->>'currency'=currency then coalesce(balance,0) else 0 end,'adjustment');
    end if;
    update public.journal_accounts set data=account where owner=uid;
    return;
  end if;

  if kind in ('strategy','deleteStrategy') then
    strategy := command->'strategy';
    record_id := coalesce(strategy->>'id',command->>'id')::uuid;
    if kind='deleteStrategy' then
      delete from public.journal_strategies where owner=uid and id=record_id;
      update public.journal_markets set data=jsonb_set(data,'{strategyIds}',(data->'strategyIds') - record_id::text)
        where owner=uid and (data->'strategyIds') ? record_id::text;
      return;
    end if;
    if (length(btrim(strategy->>'name')) between 1 and 80) is not true or jsonb_typeof(strategy->'conditions') is distinct from 'array'
      or jsonb_array_length(strategy->'conditions')>15 or
      (strategy->'risk' is distinct from 'null'::jsonb and not journal_private.risk_valid(strategy->'risk',account)) then
      raise exception 'Check your strategy settings.';
    end if;
    for condition in select value from jsonb_array_elements(strategy->'conditions') loop
      if (condition->>'id' ~ '^[0-9a-fA-F-]{36}$') is not true or (length(btrim(condition->>'title')) between 1 and 80) is not true
        or coalesce(condition->>'type','') not in ('text','single','multi','number','boolean')
        or jsonb_typeof(condition->'required') is distinct from 'boolean'
        or jsonb_typeof(condition->'options') is distinct from 'array'
        or ((condition->>'type') in ('single','multi') and jsonb_array_length(condition->'options')=0) then
        raise exception 'Check the strategy conditions.';
      end if;
    end loop;
    if (select count(distinct value->>'id') from jsonb_array_elements(strategy->'conditions')) <> jsonb_array_length(strategy->'conditions') then
      raise exception 'Conditions must have unique identifiers.';
    end if;
    if not exists(select 1 from public.journal_strategies where owner=uid and id=record_id)
      and (select count(*) from public.journal_strategies where owner=uid)>=50 then raise exception 'Strategy limit reached (50/50).'; end if;
    insert into public.journal_strategies values(uid,record_id,strategy)
    on conflict (owner,id) do update set data=excluded.data;
    return;
  end if;

  if kind in ('market','deleteMarket') then
    market := command->'market';
    record_id := coalesce(market->>'id',command->>'id')::uuid;
    if kind='deleteMarket' then delete from public.journal_markets where owner=uid and id=record_id; return; end if;
    if (market->>'symbol' ~ '^[A-Z0-9][A-Z0-9./_-]{0,23}$') is not true or (length(btrim(market->>'name')) between 1 and 80) is not true
      or jsonb_typeof(market->'strategyIds') is distinct from 'array' then raise exception 'Enter a valid market.'; end if;
    if exists (select 1 from jsonb_array_elements_text(market->'strategyIds') s(id) where not exists
      (select 1 from public.journal_strategies x where x.owner=uid and x.id::text=s.id)) then raise exception 'An assigned strategy is unavailable.'; end if;
    if exists(select 1 from public.journal_markets where owner=uid and id<>record_id and data->>'symbol'=market->>'symbol') then
      raise exception 'This market is already in your list.'; end if;
    if not exists(select 1 from public.journal_markets where owner=uid and id=record_id)
      and (select count(*) from public.journal_markets where owner=uid)>=50 then raise exception 'Market limit reached (50/50).'; end if;
    if market->>'symbol' = 'XAU/USD' then
      market := market || jsonb_build_object('quote','USD','units','100','pip','0.01','step',null,'minimum',null);
    elsif market->>'symbol' = any (array['EUR/USD','GBP/USD','USD/JPY','AUD/USD','USD/CAD','USD/CHF','NZD/USD',
      'GBP/AUD','EUR/AUD','EUR/JPY','GBP/JPY','AUD/JPY','CAD/JPY','CHF/JPY','NZD/JPY','EUR/GBP',
      'GBP/CAD','GBP/CHF','GBP/NZD','EUR/CAD','EUR/CHF','EUR/NZD','AUD/CAD','AUD/NZD','AUD/CHF',
      'USD/SGD','USD/HKD','USD/MYR','USD/MXN','USD/ZAR','USD/NOK','USD/SEK','USD/PLN','EUR/PLN',
      'CAD/CHF','NZD/CAD','NZD/CHF','SGD/JPY']) then
      market := market || jsonb_build_object('quote',right(market->>'symbol',3),'units','100000',
        'pip',case when right(market->>'symbol',3)='JPY' then '0.01' else '0.0001' end,'step',null,'minimum',null);
    else
      market := market || jsonb_build_object('quote',null,'units',null,'pip',null,'step',null,'minimum',null);
    end if;
    insert into public.journal_markets values(uid,record_id,market)
    on conflict (owner,id) do update set data=excluded.data;
    return;
  end if;

  input := command->'trade';
  trade_id := coalesce(input->>'id',command->>'id')::uuid;
  select status,data into current_status,old_item from public.journal_trades where owner=uid and id=trade_id;
  if kind in ('draft','activate') then
    if current_status is not null and current_status<>'draft' then
      if kind='activate' and current_status='idea' then return; end if;
      raise exception 'This trade is no longer a draft.';
    end if;
    if kind='draft' and current_status is null and draft_count>=50 then raise exception 'Draft limit reached (50/50).'; end if;
    if kind='activate' and active_count>=50 then raise exception 'Active trade limit reached (50/50).'; end if;
    if kind='activate' and monthly_losses >= (account->>'monthlyLimit')::integer then raise exception 'Monthly loss limit reached.'; end if;
    select data into market from public.journal_markets where owner=uid and id=(input->>'marketId')::uuid;
    select data into strategy from public.journal_strategies where owner=uid and id=(input->>'strategyId')::uuid;
    if market is null or strategy is null or not (market->'strategyIds' ? (input->>'strategyId')) then
      raise exception 'Select a market and one of its assigned strategies.';
    end if;
    entry := journal_private.number(input->>'entry');
    stop := journal_private.number(input->>'stop');
    target := journal_private.number(input->>'target');
    direction := case input->>'side' when 'buy' then 1 when 'sell' then -1 end;
    if (entry>0 and stop>0 and (entry-stop)*direction>0) is not true or
      (nullif(btrim(input->>'target'),'') is not null and (target>0 and (target-entry)*direction>0) is not true) then
      raise exception 'Check entry, stop loss and take profit.';
    end if;
    if jsonb_typeof(input->'answers') is distinct from 'object' then raise exception 'Check the trade conditions.'; end if;
    for condition in select value from jsonb_array_elements(strategy->'conditions') loop
      answer := input->'answers'->(condition->>'id');
      if answer is null or answer='null'::jsonb or answer='""'::jsonb or answer='[]'::jsonb then
        if (condition->>'required')::boolean then raise exception 'Complete %.',condition->>'title'; end if;
        continue;
      end if;
      if (case condition->>'type'
        when 'text' then jsonb_typeof(answer)='string' and length(btrim(answer#>>'{}')) between 1 and 2000
        when 'number' then journal_private.number(answer#>>'{}') is not null
        when 'single' then jsonb_typeof(answer)='string' and condition->'options' ? (answer#>>'{}')
        when 'multi' then jsonb_typeof(answer)='array' and condition->'options' @> answer
        when 'boolean' then jsonb_typeof(answer)='boolean'
        else false end) is not true then raise exception 'Check %.',condition->>'title'; end if;
    end loop;
    next_status := case kind when 'draft' then 'draft' else 'idea' end;
    if kind='activate' then
      risk := coalesce(nullif(strategy->'risk','null'),account->'risk');
      factor := case when last_pnl<0 then journal_private.number(account->>'lossFactor')
        when last_pnl>0 then journal_private.number(account->>'winFactor') else 100 end;
      if risk->>'mode'='fixed' then conversion := journal_private.fixed_conversion(risk,account); end if;
      if balance is not null and (risk->>'mode'<>'fixed' or conversion is not null) then
        amount := trunc(least(
          (case risk->>'mode' when 'percentage' then balance*journal_private.number(risk->>'value')/100
           else journal_private.number(risk->>'value')*conversion end)*factor/100,greatest(balance,0)*.05),2);
        amount := greatest(amount,0);
      end if;
      fx := journal_private.rate(market->>'quote',currency);
      conversion := case when market->>'quote'=currency then 1 else journal_private.number(fx->>'rate') end;
      units := journal_private.number(market->>'units');
      step := journal_private.number(coalesce(market->>'step',account->>'lotStep'));
      distance := abs(entry-stop);
      if target is not null then ratio := round(abs(target-entry)/distance,2); end if;
      if amount is not null and conversion>0 and units>0 and step>0 then
        lots := floor(amount/(distance*units*conversion)/step)*step;
        below_min := lots<coalesce(journal_private.number(market->>'minimum'),step);
        if below_min then lots := null; end if;
      end if;
      estimate := jsonb_build_object('risk',amount::text,'percent',case when balance>0 then round(amount/balance*100,2)::text end,
        'lots',lots::text,'ratio',ratio::text,'rate',fx,'belowMinimum',below_min,
        'riskRate',case when risk->>'mode'='fixed' then journal_private.rate(risk->>'currency',currency) end);
    end if;
    item := jsonb_build_object('id',trade_id,'marketId',input->>'marketId','strategyId',input->>'strategyId','side',input->>'side',
      'entry',entry::text,'stop',stop::text,'target',coalesce(target::text,''),'answers',input->'answers',
      'status',next_status,'symbol',market->>'symbol','strategyName',strategy->>'name','conditions',strategy->'conditions',
      'met','{}'::jsonb,'currency',currency,'estimate',estimate,'filled',null,'exit',null,'pnl',null,'multiple',null,
      'notes','','screenshot',null,'closedAt',null,'updatedAt',now());
    insert into public.journal_trades(owner,id,status,data) values(uid,trade_id,next_status,item)
      on conflict(owner,id) do update set status=excluded.status,data=excluded.data;
    return;
  end if;

  if old_item is null then raise exception 'This trade is unavailable.'; end if;
  item := old_item;
  next_status := current_status;
  if kind='deleteTrade' then
    if current_status='closed' or current_status is distinct from command->>'expected' then raise exception 'This record cannot be removed.'; end if;
    delete from public.journal_trades where owner=uid and id=trade_id;
    return;
  elsif kind='condition' then
    if current_status<>'idea' or jsonb_typeof(command->'met') is distinct from 'boolean' or not exists
      (select 1 from jsonb_array_elements(item->'conditions') c where c->>'id'=command->>'conditionId') then
      raise exception 'Condition cannot be updated.';
    end if;
    item := jsonb_set(item,array['met',command->>'conditionId'],command->'met');
  elsif kind='advance' then
    if current_status is distinct from command->>'expected' then raise exception 'This trade has already moved.'; end if;
    if monthly_losses >= (account->>'monthlyLimit')::integer then raise exception 'Monthly loss limit reached.'; end if;
    if current_status='idea' then
      if exists (select 1 from jsonb_array_elements(item->'conditions') c
        where (c->>'required')::boolean and item->'met'->(c->>'id') is distinct from 'true'::jsonb) then raise exception 'Mark every required condition as met.'; end if;
      next_status:='conditions_met';
    elsif current_status='conditions_met' then next_status:='order_placed';
    elsif current_status='order_placed' then next_status:='in_trade'; item:=jsonb_set(item,'{filled}',item->'entry');
    else raise exception 'This trade cannot move forward.'; end if;
  elsif kind='filled' then
    filled := journal_private.number(command->>'value');
    if current_status<>'in_trade' or (filled>0) is not true then raise exception 'Enter a valid filled entry.'; end if;
    item := jsonb_set(item,'{filled}',to_jsonb(filled::text));
  elsif kind='close' then
    if current_status='closed' then return; end if;
    exit_price := journal_private.number(command->>'exit');
    pnl := journal_private.number(command->>'pnl');
    close_time := (command->>'closedAt')::timestamptz;
    if current_status<>'in_trade' or (exit_price>0 and trunc(pnl,2)=pnl and close_time<=now()+interval '5 seconds') is not true
      or coalesce(length(command->>'notes'),0)>4000 then raise exception 'Enter valid close details.'; end if;
    entry := journal_private.number(coalesce(item->>'filled',item->>'entry'));
    distance := abs(entry-journal_private.number(item->>'stop'));
    direction := case item->>'side' when 'buy' then 1 else -1 end;
    if distance>0 then multiple := round((exit_price-entry)*direction/distance,2); end if;
    insert into public.journal_balance_events(owner,trade_id,currency,delta,kind) values(uid,trade_id,item->>'currency',pnl,'close');
    update public.journal_accounts set data=jsonb_set(account,'{balance}',to_jsonb((coalesce(balance,0)+pnl)::text)) where owner=uid;
    next_status:='closed';
    item := item || jsonb_build_object('exit',exit_price::text,'pnl',pnl::text,'multiple',multiple::text,'notes',coalesce(command->>'notes',''),'closedAt',close_time);
  elsif kind='screenshot' then
    if current_status<>'closed' or (command->>'path' is not null and not exists
      (select 1 from storage.objects o where o.bucket_id='trade-screenshots' and o.name=command->>'path'
        and o.name like uid::text || '/' || trade_id::text || '/%')) then raise exception 'This screenshot is unavailable.'; end if;
    item := jsonb_set(item,'{screenshot}',coalesce(command->'path','null'::jsonb));
  else raise exception 'Unknown journal action.'; end if;

  update public.journal_trades set status=next_status,closed_at=coalesce(close_time,closed_at),
    data=item || jsonb_build_object('status',next_status,'updatedAt',now()) where owner=uid and id=trade_id;
end
$$;

revoke execute on function public.initialize_journal(text,text), public.journal_fx(text,text), public.journal_command(jsonb) from public, anon;
grant execute on function public.initialize_journal(text,text), public.journal_fx(text,text), public.journal_command(jsonb) to authenticated;
