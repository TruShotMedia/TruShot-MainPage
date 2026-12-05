-- Isolated verification. Does not alter any existing workspace or TV settings.
begin;
do $$
declare workspace uuid := gen_random_uuid();
declare i integer;
begin
  insert into public."website-workspaces" (id, name, slug)
  values (workspace, 'Dining TV QA', 'dining-tv-qa-' || workspace::text);
  insert into public.website_dining_tv_settings (workspace_id) values (workspace);
  if public.consume_dining_tv_attempt(workspace) then raise exception 'Disabled display accepted unlock attempt'; end if;
  begin
    update public.website_dining_tv_settings set enabled = true where workspace_id = workspace;
    raise exception 'Passwordless enable was accepted';
  exception when check_violation then null;
  end;
  update public.website_dining_tv_settings set enabled = true, password_hash = 'test-only' where workspace_id = workspace;
  for i in 1..12 loop
    if not public.consume_dining_tv_attempt(workspace) then raise exception 'Expected available attempt %', i; end if;
  end loop;
  if public.consume_dining_tv_attempt(workspace) then raise exception 'Rate limit exceeded'; end if;
  update public.website_dining_tv_settings set attempt_window = now() - interval '6 minutes' where workspace_id = workspace;
  if not public.consume_dining_tv_attempt(workspace) then raise exception 'Attempt window did not reset'; end if;
  if has_table_privilege('anon', 'public.website_dining_tv_settings', 'select')
     or has_table_privilege('authenticated', 'public.website_dining_tv_settings', 'select')
     or has_table_privilege('anon', 'public.website_dining_tv_photos', 'select')
     or has_table_privilege('authenticated', 'public.website_dining_tv_photos', 'select')
     or has_function_privilege('anon', 'public.consume_dining_tv_attempt(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.consume_dining_tv_attempt(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.consume_dining_tv_attempt(uuid)', 'execute') then
    raise exception 'Unexpected TV database grants';
  end if;
  if not exists (select 1 from storage.buckets where id = 'dining-room-tv-photos'
    and not public and file_size_limit = 3800000 and allowed_mime_types = array['image/jpeg']) then raise exception 'Photo bucket was not private and constrained'; end if;
end $$;
select 'PASS: disabled by default, password required, persistent attempt budget, service-only data, private photo bucket' as dining_tv;
rollback;
