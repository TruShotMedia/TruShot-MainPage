-- The MCP connector has its own grants. Outlook subscriptions are untouched.
create table public."website-autopacific-mcp-grants" (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace_id uuid not null references public."website-workspaces"(id) on delete cascade,
  redirect_uri text not null,
  code_hash text unique,
  challenge text,
  code_until timestamptz,
  access_hash text unique,
  access_until timestamptz,
  refresh_hash text unique,
  valid_until timestamptz not null,
  authorized_at timestamptz not null default now(),
  check (code_hash is null or code_hash ~ '^[a-f0-9]{64}$'),
  check (access_hash is null or access_hash ~ '^[a-f0-9]{64}$'),
  check (refresh_hash is null or refresh_hash ~ '^[a-f0-9]{64}$')
);
alter table public."website-autopacific-mcp-grants" enable row level security;
revoke all on public."website-autopacific-mcp-grants" from public, anon, authenticated, service_role;
grant select, insert, update, delete on public."website-autopacific-mcp-grants" to service_role;

create schema "website-mcp-private";
revoke all on schema "website-mcp-private" from public, anon, authenticated;
grant usage on schema "website-mcp-private" to service_role;

create function "website-mcp-private".eligible(p_user uuid,p_workspace uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists (select 1 from public."website-portal-users" p
    where p.user_id=p_user and p.workspace_id=p_workspace and p.portal_key='autopacific' and p.is_active)
  and exists (select 1 from public."website-production-team" t
    where t.user_id=p_user and t.workspace_id=p_workspace and t.role in ('manager','videographer') and t.is_active);
$$;
revoke all on function "website-mcp-private".eligible(uuid,uuid) from public, anon, authenticated;
grant execute on function "website-mcp-private".eligible(uuid,uuid) to service_role;

create function public."website-mcp-calendar-list"(p_hash text,p_from date,p_to date)
returns jsonb language sql stable security invoker set search_path='' as $$
with permitted as materialized (
  select g.user_id,g.workspace_id from public."website-autopacific-mcp-grants" g
  where g.access_hash=p_hash and g.access_until>now() and g.valid_until>now()
  and p_to-p_from between 0 and 92
  and "website-mcp-private".eligible(g.user_id,g.workspace_id)
), target as materialized (
  select c.id,c.workspace_id,p.user_id from public."website-clients" c join permitted p using(workspace_id)
  where lower(c.name)='autopacific group' and c.archived_at is null
), jobs as materialized (
  select j.id,j.title,j.workspace_id,j.shoot_date,j.shoot_time,j.shoot_end_time,j.due_date,j.due_time,j.location,
    j.assignee_ids,j.updated_at,s.key as status_key,s.label as status,t.user_id
  from public."website-jobs" j join target t on t.id=j.client_id and t.workspace_id=j.workspace_id
  join public."website-job-statuses" s on s.id=j.status_id and s.workspace_id=j.workspace_id
  where j.archived_at is null
), entries as (
  select e.id, e.event_kind::text as kind,e.title,e.location,e.start_date,e.start_time,e.end_date,e.end_time,e.is_all_day,
    e.updated_at,null::text as status,(e.event_kind='event' and e.assignee_ids=array[t.user_id]) as editable
  from public."website-calendar-events" e join target t on t.id=e.client_id and t.workspace_id=e.workspace_id
  where e.assignee_ids @> array[t.user_id] and e.end_date>=p_from and e.start_date<=p_to
  union all
  select j.id,'shoot',j.title,j.location,j.shoot_date,j.shoot_time,j.shoot_date,j.shoot_end_time,
    j.shoot_time is null,j.updated_at,j.status,false from jobs j
  where j.assignee_ids @> array[j.user_id] and j.status_key<>'delayed' and j.shoot_date between p_from and p_to
  union all
  select j.id,'job_deadline',j.title,null,j.due_date,j.due_time,j.due_date,null,
    j.due_time is null,j.updated_at,j.status,false from jobs j
  where j.assignee_ids @> array[j.user_id] and j.status_key<>'delayed' and j.due_date between p_from and p_to
  union all
  select t.id,'task_deadline',t.title,null,coalesce(t.due_date,j.due_date),t.due_time,coalesce(t.due_date,j.due_date),null,
    t.due_time is null,t.updated_at,s.label,false
  from public."website-job-tasks" t join jobs j on j.id=t.job_id and j.workspace_id=t.workspace_id
  join public."website-task-statuses" s on s.id=t.status_id and s.workspace_id=t.workspace_id
  where t.archived_at is null and t.assignee_ids @> array[j.user_id] and s.key<>'delayed'
    and coalesce(t.due_date,j.due_date) between p_from and p_to
  union all
  select f.id,'flight',f.title,concat(f.origin_location,' → ',f.destination_location),f.departure_date,f.departure_time,
    f.arrival_date,f.arrival_time,false,f.updated_at,null,false
  from public."website-flight-events" f join target t on t.id=f.client_id and t.workspace_id=f.workspace_id
  where f.assignee_ids @> array[t.user_id] and f.arrival_date>=p_from and f.departure_date<=p_to
), ordered as (
  select * from entries order by start_date,is_all_day desc,start_time nulls first,kind,id limit 401
)
select case when (select count(*) from target)=1
  then coalesce((select jsonb_agg(to_jsonb(ordered) order by start_date,is_all_day desc,start_time nulls first,kind,id) from ordered),'[]'::jsonb)
  else null end;
$$;
revoke all on function public."website-mcp-calendar-list"(text,date,date) from public, anon, authenticated;
grant execute on function public."website-mcp-calendar-list"(text,date,date) to service_role;

-- Table writes are not granted to service_role. This unexposed bridge checks
-- the active grant, workspace, client and sole assignment within the write.
create function "website-mcp-private".save_event(
  p_hash text,p_id uuid,p_expected timestamptz,p_title text,p_location text,
  p_start date,p_start_time time,p_end date,p_end_time time,p_all_day boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor public."website-autopacific-mcp-grants"%rowtype;
  target_client uuid;
  saved public."website-calendar-events"%rowtype;
begin
  select g.* into actor from public."website-autopacific-mcp-grants" g
  where g.access_hash=p_hash and g.access_until>now() and g.valid_until>now()
    and "website-mcp-private".eligible(g.user_id,g.workspace_id) for update;
  if not found then return null; end if;
  select c.id into strict target_client from public."website-clients" c
  where c.workspace_id=actor.workspace_id and lower(c.name)='autopacific group' and c.archived_at is null;
  if p_end-p_start not between 0 and 92 then return null; end if;
  if p_expected is null then
    insert into public."website-calendar-events"
      (id,workspace_id,client_id,title,location,start_date,start_time,end_date,end_time,is_all_day,assignee_ids,created_by,updated_by,event_kind)
    values (p_id,actor.workspace_id,target_client,p_title,p_location,p_start,p_start_time,p_end,p_end_time,p_all_day,
      array[actor.user_id],actor.user_id,actor.user_id,'event')
    on conflict (id) do nothing returning * into saved;
    if not found then
      -- A retry with the same request ID and identical fields is safe.
      select e.* into saved from public."website-calendar-events" e
      where e.id=p_id and e.workspace_id=actor.workspace_id and e.client_id=target_client
        and e.assignee_ids=array[actor.user_id] and e.created_by=actor.user_id and e.event_kind='event'
        and e.title=p_title and e.location is not distinct from p_location and e.start_date=p_start
        and e.start_time is not distinct from p_start_time and e.end_date=p_end
        and e.end_time is not distinct from p_end_time and e.is_all_day=p_all_day;
    end if;
  else
    update public."website-calendar-events" e
    set title=p_title,location=p_location,start_date=p_start,start_time=p_start_time,
        end_date=p_end,end_time=p_end_time,is_all_day=p_all_day,updated_by=actor.user_id
    where e.id=p_id and e.workspace_id=actor.workspace_id and e.client_id=target_client
      and e.assignee_ids=array[actor.user_id] and e.event_kind='event' and e.updated_at=p_expected
    returning * into saved;
  end if;
  if saved.id is null then return null; end if;
  return jsonb_build_object('id',saved.id,'kind','event','title',saved.title,'location',saved.location,
    'start_date',saved.start_date,'start_time',saved.start_time,'end_date',saved.end_date,'end_time',saved.end_time,
    'is_all_day',saved.is_all_day,'updated_at',saved.updated_at,'editable',true);
end;
$$;
revoke all on function "website-mcp-private".save_event(text,uuid,timestamptz,text,text,date,time,date,time,boolean) from public, anon, authenticated;
grant execute on function "website-mcp-private".save_event(text,uuid,timestamptz,text,text,date,time,date,time,boolean) to service_role;

create function public."website-mcp-calendar-save"(
  p_hash text,p_id uuid,p_expected timestamptz,p_title text,p_location text,
  p_start date,p_start_time time,p_end date,p_end_time time,p_all_day boolean
) returns jsonb language sql security invoker set search_path='' as $$
  select "website-mcp-private".save_event(p_hash,p_id,p_expected,p_title,p_location,p_start,p_start_time,p_end,p_end_time,p_all_day);
$$;
revoke all on function public."website-mcp-calendar-save"(text,uuid,timestamptz,text,text,date,time,date,time,boolean) from public, anon, authenticated;
grant execute on function public."website-mcp-calendar-save"(text,uuid,timestamptz,text,text,date,time,date,time,boolean) to service_role;
