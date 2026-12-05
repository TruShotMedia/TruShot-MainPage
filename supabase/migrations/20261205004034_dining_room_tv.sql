-- Applied to the linked project as migration 20261205004034.
begin;

create table public.website_dining_tv_settings (
  workspace_id uuid primary key references public."website-workspaces"(id) on delete cascade,
  enabled boolean not null default false,
  password_hash text,
  session_key uuid not null default gen_random_uuid(),
  slides text[] not null default '{dashboard,agenda,photos,clock}',
  slide_seconds integer not null default 25 check (slide_seconds between 10 and 120),
  show_titles boolean not null default true,
  include_outlook boolean not null default false,
  attempts integer not null default 0 check (attempts between 0 and 12),
  attempt_window timestamptz not null default now(),
  check (not enabled or password_hash is not null),
  check (cardinality(slides) between 1 and 4 and slides <@ '{dashboard,agenda,photos,clock}'::text[])
);

create table public.website_dining_tv_photos (
  workspace_id uuid not null references public.website_dining_tv_settings(workspace_id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 120),
  enabled boolean not null default true,
  width integer not null check (width between 1 and 4096),
  height integer not null check (height between 1 and 4096),
  created_at timestamptz not null default now(),
  primary key (workspace_id, id)
);
create index website_dining_tv_photos_recent on public.website_dining_tv_photos (workspace_id, created_at, id);

alter table public.website_dining_tv_settings enable row level security;
alter table public.website_dining_tv_photos enable row level security;
revoke all on public.website_dining_tv_settings, public.website_dining_tv_photos from public, anon, authenticated;
grant select, insert, update on public.website_dining_tv_settings to service_role;
grant select, insert, update, delete on public.website_dining_tv_photos to service_role;

-- One persisted budget across function instances; no caller-controlled IP key or table growth.
create function public.consume_dining_tv_attempt(p_workspace_id uuid)
returns boolean language sql volatile security invoker set search_path = '' as $$
  with allowed as (
    update public.website_dining_tv_settings
    set attempts = case when attempt_window <= now() - interval '5 minutes' then 1 else attempts + 1 end,
        attempt_window = case when attempt_window <= now() - interval '5 minutes' then now() else attempt_window end
    where workspace_id = p_workspace_id and enabled
      and (attempts < 12 or attempt_window <= now() - interval '5 minutes')
    returning 1
  )
  select exists (select 1 from allowed);
$$;
revoke all on function public.consume_dining_tv_attempt(uuid) from public, anon, authenticated;
grant execute on function public.consume_dining_tv_attempt(uuid) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dining-room-tv-photos', 'dining-room-tv-photos', false, 3800000, array['image/jpeg']);

commit;
