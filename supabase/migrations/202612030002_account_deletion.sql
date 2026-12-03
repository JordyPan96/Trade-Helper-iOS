create table public.journal_apple_grants (
  owner uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null
);
create table public.journal_deletions (
  owner uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
alter table public.journal_apple_grants enable row level security;
alter table public.journal_deletions enable row level security;
revoke all on public.journal_apple_grants,public.journal_deletions from public,anon,authenticated;
grant select,insert,update,delete on public.journal_apple_grants,public.journal_deletions to service_role;

create function public.journal_is_deleting() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.journal_deletions where owner=auth.uid())
$$;
revoke execute on function public.journal_is_deleting() from public,anon;
grant execute on function public.journal_is_deleting() to authenticated;

create function public.journal_begin_deletion(account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.journal_accounts where owner=account_id for update;
  insert into public.journal_deletions(owner) values(account_id) on conflict do nothing;
end
$$;
revoke execute on function public.journal_begin_deletion(uuid) from public,anon,authenticated;
grant execute on function public.journal_begin_deletion(uuid) to service_role;

alter function public.journal_command(jsonb) rename to journal_apply_command;
revoke execute on function public.journal_apply_command(jsonb) from public,anon,authenticated;
create function public.journal_command(command jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.journal_accounts where owner=auth.uid() for update;
  if public.journal_is_deleting() then raise exception 'Your account is being deleted.'; end if;
  perform public.journal_apply_command(command);
end
$$;
revoke execute on function public.journal_command(jsonb) from public,anon;
grant execute on function public.journal_command(jsonb) to authenticated;

drop policy trade_screenshot_insert on storage.objects;
create policy trade_screenshot_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'trade-screenshots'
  and (storage.foldername(name))[1] = (select auth.uid())::text
  and not (select public.journal_is_deleting())
  and exists (select 1 from public.journal_trades t where t.owner = (select auth.uid())
    and t.id::text = (storage.foldername(name))[2] and t.status = 'closed')
);
