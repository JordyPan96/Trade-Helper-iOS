alter table public.journal_deletions add column apple_revoked boolean not null default false;

drop function public.journal_begin_deletion(uuid);
create function public.journal_begin_deletion(account_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.journal_accounts where owner=account_id for update;
  insert into public.journal_deletions(owner) values(account_id) on conflict do nothing;
  return (select apple_revoked from public.journal_deletions where owner=account_id);
end
$$;

create function public.journal_record_apple_revocation(account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.journal_deletions set apple_revoked=true where owner=account_id;
  if not found then raise exception 'Account deletion has not started.'; end if;
  delete from public.journal_apple_grants where owner=account_id;
end
$$;

create function public.journal_save_apple_grant(account_id uuid, token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.journal_accounts where owner=account_id for update;
  if exists (select 1 from public.journal_deletions where owner=account_id) then return; end if;
  insert into public.journal_apple_grants(owner,refresh_token) values(account_id,token)
  on conflict(owner) do update set refresh_token=excluded.refresh_token;
end
$$;

revoke execute on function public.journal_begin_deletion(uuid), public.journal_record_apple_revocation(uuid), public.journal_save_apple_grant(uuid,text) from public,anon,authenticated;
grant execute on function public.journal_begin_deletion(uuid), public.journal_record_apple_revocation(uuid), public.journal_save_apple_grant(uuid,text) to service_role;

create function public.journal_screenshot_batch(account_id uuid) returns table(path text)
language sql stable security definer set search_path = '' as $$
  select name from storage.objects
  where bucket_id='trade-screenshots' and name like account_id::text || '/%'
    and exists (select 1 from public.journal_deletions where owner=account_id)
  order by name limit 100
$$;
revoke execute on function public.journal_screenshot_batch(uuid) from public,anon,authenticated;
grant execute on function public.journal_screenshot_batch(uuid) to service_role;

drop function public.initialize_journal(text,text);
create function public.initialize_journal(zone text, full_name text default '') returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); valid_zone text;
begin
  if uid is null then raise exception 'Sign in to access your journal.'; end if;
  if public.journal_is_deleting() then return true; end if;
  select name into valid_zone from pg_catalog.pg_timezone_names where name = zone limit 1;
  insert into public.journal_accounts(owner,data) values (uid,jsonb_build_object(
    'currency','AUD','balance',null,'timezone',coalesce(valid_zone,'UTC'),
    'risk',jsonb_build_object('mode','percentage','value','1.5'),'lotStep','0.01','monthlyLimit',5,
    'lossFactor','100','winFactor','100','name',left(coalesce(full_name,''),80),'phone',''))
  on conflict do nothing;
  return false;
end
$$;
revoke execute on function public.initialize_journal(text,text) from public,anon;
grant execute on function public.initialize_journal(text,text) to authenticated;
