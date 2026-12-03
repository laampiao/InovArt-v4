-- The v1 receipt stays available for historical upload sessions. Version 2
-- accepts only an explicit human work declaration, even on privileged intake.
alter function public.save_submission(uuid, jsonb, text, jsonb) set schema private;
revoke all on function private.save_submission(uuid, jsonb, text, jsonb) from public, anon, authenticated, service_role;

create function public.save_submission(p_id uuid, p_data jsonb, p_portrait text, p_works jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  version text := p_data->>'authorship_policy_version';
  target uuid;
begin
  if auth.jwt()->>'role' is distinct from 'service_role' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if version = '2026-12-03' then
    if jsonb_typeof(p_works) is distinct from 'array' or exists (
      select 1 from jsonb_array_elements(p_works) item
      where item->>'authorship' is distinct from 'human_original' or nullif(trim(item->>'assistance_notes'), '') is not null
    ) then raise exception 'Declaração de autoria incompatível com a política vigente.' using errcode = '22023'; end if;
    target := private.save_submission(p_id, jsonb_set(p_data, '{authorship_policy_version}', '"2026-12-02"'), p_portrait, p_works);
    update public.submission_works set authorship_policy_version = version where submission_id = target;
    return target;
  end if;
  return private.save_submission(p_id, p_data, p_portrait, p_works);
end
$$;
revoke all on function public.save_submission(uuid, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_submission(uuid, jsonb, text, jsonb) to service_role;
