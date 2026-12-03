create function public.journal_sync_state() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'deleting', public.journal_is_deleting(),
    'revision', (select revision from public.journal_accounts where owner=(select auth.uid()))
  )
$$;

revoke execute on function public.journal_sync_state() from public, anon;
grant execute on function public.journal_sync_state() to authenticated;
