create table public.journal_ecb_rates (
  code text not null check (code ~ '^[A-Z]{3}$'),
  date date not null,
  rate numeric not null check (rate > 0),
  primary key (code, date)
);

alter table public.journal_ecb_rates enable row level security;
revoke all on public.journal_ecb_rates from public, anon, authenticated;
grant select, insert, update on public.journal_ecb_rates to service_role;
