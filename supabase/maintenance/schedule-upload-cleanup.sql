-- Apply only to an explicitly selected isolated or production project after
-- provisioning the maintenance token and matching Vault secrets.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

do $$
begin
  if not exists (
    select 1 from vault.decrypted_secrets
    where name = 'inovart_cleanup_endpoint'
      and decrypted_secret ~ '^https://[a-z0-9.-]+/functions/v1/inovart-api$'
  ) or not exists (
    select 1 from vault.decrypted_secrets
    where name = 'inovart_cleanup_token'
      and char_length(decrypted_secret) between 32 and 256
  ) then
    raise exception 'Configure the InovArt cleanup endpoint and maintenance token in Vault.';
  end if;

  perform cron.schedule('inovart-cleanup-expired-uploads', '*/5 * * * *', $job$
    select net.http_post(
      url := endpoint.decrypted_secret,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-inovart-action', 'cleanup_expired_uploads',
        'x-inovart-token', token.decrypted_secret
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    )
    from vault.decrypted_secrets endpoint
    cross join vault.decrypted_secrets token
    where endpoint.name = 'inovart_cleanup_endpoint'
      and token.name = 'inovart_cleanup_token'
  $job$);
end
$$;