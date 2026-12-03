set local role service_role;
insert into public.contact_messages(id,name,email,subject,message)
values ('c1111111-1000-4000-8000-000000000001','Contato teste','reply@example.test','Assunto de teste','Mensagem privada da caixa de entrada.');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001"}', true);
do $$ begin
  if exists(select 1 from public.contact_messages) then raise exception 'Common account read a private message'; end if;
end $$;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"a1a1a1a1-0000-4000-8000-000000000001","app_metadata":{"role":"admin"}}', true);
update public.contact_messages set status='replied' where id='c1111111-1000-4000-8000-000000000001';
update public.contact_messages set status='archived' where id='c1111111-1000-4000-8000-000000000001';
do $$ begin
  if (select count(*) from public.moderation_events where action='contact_status_changed' and details->>'message_id'='c1111111-1000-4000-8000-000000000001') <> 2 then
    raise exception 'Inbox status changes were not recorded';
  end if;
end $$;
reset role;
