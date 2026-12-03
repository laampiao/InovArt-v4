-- Run as the database owner in the explicitly authorized Supabase project
-- after the holder has signed in through Google and verified this identity.
do $$
declare
  identity_id uuid;
  admin_email text := lower(nullif(trim(current_setting('inovart.admin_email', true)), ''));
begin
  if admin_email is null then
    raise exception 'Configure inovart.admin_email nesta transação.' using errcode = '22023';
  end if;
  select u.id into strict identity_id
  from auth.users u
  where lower(u.email) = admin_email and u.email_confirmed_at is not null
    and exists (
      select 1 from auth.identities i
      where i.user_id = u.id and i.provider = 'google'
        and lower(i.identity_data->>'email') = admin_email
        and lower(i.identity_data->>'email_verified') = 'true'
    )
  for update;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
  where id = identity_id
    and raw_app_meta_data->>'role' is distinct from 'admin';

  if found then
    insert into public.moderation_events(action, details)
    values ('admin_provisioned', jsonb_build_object('user_id', identity_id, 'verification', 'google_verified'));
  end if;
end
$$;
