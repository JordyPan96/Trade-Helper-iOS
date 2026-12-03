alter table public.journal_accounts add column revision bigint not null default 0;

alter function public.journal_command(jsonb) set schema journal_private;
revoke execute on function journal_private.journal_command(jsonb) from public, anon, authenticated;

create function public.journal_command(command jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  previous_revision bigint;
  next_revision bigint;
  receipt jsonb;
begin
  select revision into previous_revision from public.journal_accounts where owner=uid for update;
  receipt := journal_private.journal_command(command);
  update public.journal_accounts set revision=revision+1 where owner=uid returning revision into next_revision;
  return receipt || jsonb_build_object('previousRevision', previous_revision, 'revision', next_revision);
end
$$;

revoke execute on function public.journal_command(jsonb) from public, anon;
grant execute on function public.journal_command(jsonb) to authenticated;
