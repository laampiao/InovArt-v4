-- Service credentials are needed only by the Edge Function. Browser roles keep the ownership policies.
grant select on public.artist_applications, public.artist_work_revisions to service_role;

alter table public.contact_messages drop constraint contact_messages_status_check;
alter table public.contact_messages add constraint contact_messages_status_check
  check (status in ('new', 'read', 'resolved', 'replied', 'archived'));

create function private.audit_contact_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    insert into public.moderation_events(actor_id, action, details)
    values (auth.uid(), 'contact_status_changed', jsonb_build_object('message_id', new.id, 'from', old.status, 'to', new.status));
  end if;
  return new;
end
$$;
revoke all on function private.audit_contact_status() from public, anon, authenticated, service_role;
create trigger audit_contact_status after update of status on public.contact_messages
for each row execute function private.audit_contact_status();

-- Keep declarations as historical evidence. Block future approvals/publications of known assisted work.
create function private.enforce_current_legacy_authorship()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'artisan_submissions' then
    if new.status = 'approved' and old.status <> 'approved'
      and exists (select 1 from public.submission_works
        where submission_id = new.id and authorship = 'human_assisted') then
      raise exception 'A proposta contém obra com uso de IA declarado. Solicite nova proposta conforme as diretrizes.' using errcode = '22023';
    end if;
  elsif new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published')
    and exists (select 1 from public.submission_works
      where id = new.source_work_id and authorship = 'human_assisted') then
    raise exception 'Esta obra tem uso de IA declarado nas informações de origem.' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function private.enforce_current_legacy_authorship() from public, anon, authenticated, service_role;
create trigger enforce_legacy_submission_policy before update of status on public.artisan_submissions
for each row execute function private.enforce_current_legacy_authorship();
create trigger enforce_legacy_work_policy before insert or update of status on public.works
for each row execute function private.enforce_current_legacy_authorship();

create function public.list_unreferenced_artist_uploads()
returns setof text language sql security definer set search_path = '' as $$
  select object.name from storage.objects object
  where object.bucket_id = 'artist-review-media' and object.created_at < now() - interval '7 days'
    and not exists (
      select 1 from public.artist_applications profile
      where profile.profile->>'portrait_path' = object.name or profile.pending_profile->>'portrait_path' = object.name
    )
    and not exists (
      select 1 from public.artist_work_revisions revision
      where revision.content->'image_paths' ? object.name
    )
  order by object.created_at
  limit 50
$$;
revoke all on function public.list_unreferenced_artist_uploads() from public, anon, authenticated;
grant execute on function public.list_unreferenced_artist_uploads() to service_role;
