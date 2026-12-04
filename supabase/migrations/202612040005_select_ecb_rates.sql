create or replace function journal_private.rate(from_code text, to_code text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'rate', trim_scale(round(quote.rate / base.rate, 18))::text,
    'date', base.date,
    'source', 'ECB'
  )
  from public.journal_ecb_rates base
  join public.journal_ecb_rates quote using (date)
  where base.code = from_code and quote.code = to_code and from_code <> to_code
  order by base.date desc
  limit 1
$$;
