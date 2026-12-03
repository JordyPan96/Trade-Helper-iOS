revoke all on table public.journal_accounts, public.journal_strategies, public.journal_markets,
  public.journal_trades, public.journal_balance_events, public.journal_usd_rates,
  public.journal_apple_grants, public.journal_deletions from public, anon, authenticated;
revoke all on sequence public.journal_balance_events_id_seq from public, anon, authenticated;
grant select on table public.journal_accounts, public.journal_strategies,
  public.journal_markets, public.journal_trades to authenticated;

revoke execute on function public.initialize_journal(text, text), public.journal_fx(text, text),
  public.journal_command(jsonb), public.journal_is_deleting(), public.journal_sync_state() from public, anon;
grant execute on function public.initialize_journal(text, text), public.journal_fx(text, text),
  public.journal_command(jsonb), public.journal_is_deleting(), public.journal_sync_state() to authenticated;

revoke execute on function public.journal_apply_command(jsonb), public.journal_begin_deletion(uuid),
  public.journal_record_apple_revocation(uuid), public.journal_save_apple_grant(uuid, text),
  public.journal_screenshot_batch(uuid) from public, anon, authenticated;
grant execute on function public.journal_begin_deletion(uuid), public.journal_record_apple_revocation(uuid),
  public.journal_save_apple_grant(uuid, text), public.journal_screenshot_batch(uuid) to service_role;

notify pgrst, 'reload schema';
