-- 0004 · Scheduled jobs (pg_cron runs in UTC).
-- Source: docs/specs/05-backend-schema.md ("Scheduled jobs").
--
-- send-alerts needs two secrets in Supabase Vault (run once per project, in the
-- SQL editor; never commit the values):
--   select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--   select vault.create_secret('<service-role-key>', 'service_role_key');

create function invoke_send_alerts() returns void
language plpgsql security definer
set search_path = public, extensions
as $$
declare
  v_url text;
  v_key text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'service_role_key';
  if v_url is null or v_key is null then
    return; -- not configured yet (local dev): skip quietly
  end if;
  -- Only call the function when someone could actually get an alert.
  if not exists (select 1 from push_subscriptions s join bus_positions bp on bp.route_id = s.route_id
                 where s.active) then
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/send-alerts',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_key,
      'Content-Type', 'application/json'),
    body := '{}'::jsonb);
end $$;

revoke execute on function invoke_send_alerts() from public, anon, authenticated;

create function purge_old_data() returns void
language sql security definer
set search_path = public, extensions
as $$
  -- Raw GPS: 7 days (Backend Schema "Data retention").
  delete from locations where received_at < now() - interval '7 days';
  -- Alert dedupe rows: 90 days.
  delete from alert_deliveries where sent_at < now() - interval '90 days';
  -- Subscriptions for routes or stops that no longer exist are cascaded;
  -- inactive ones older than 90 days are dropped.
  delete from push_subscriptions where not active and created_at < now() - interval '90 days';
$$;

revoke execute on function purge_old_data() from public, anon, authenticated;

select cron.schedule('send-alerts', '* * * * *', 'select public.invoke_send_alerts()');
select cron.schedule('auto-end-trips', '* * * * *', 'select public.auto_end_trips()');
-- 03:00 IST = 21:30 UTC
select cron.schedule('purge-old-data', '30 21 * * *', 'select public.purge_old_data()');
