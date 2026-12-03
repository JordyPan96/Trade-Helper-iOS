-- Run after storing the function URL and the same job key in Vault.
-- Required names: trade_helper_refresh_url and trade_helper_cron_secret.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule('trade-helper-reference-rates', '0 22 * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='trade_helper_refresh_url'),
    headers := jsonb_build_object(
      'content-type','application/json',
      'x-journal-job-key',(select decrypted_secret from vault.decrypted_secrets where name='trade_helper_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$job$);
