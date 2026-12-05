import "server-only";
import { addDays, format, parseISO } from "date-fns";
import { formatBrisbaneDate } from "@/lib/calendar-reminder-logic";
import { TRUSHOT_WORKSPACE_ID } from "@/lib/config";
import type { TvBooking, TvPreferences } from "@/lib/dining-room-tv";
import type { CalendarCustomEvent } from "@/lib/types";
import type { TvService } from "./dining-room-tv-store";

type BookingInput = Omit<TvBooking, "title"> & { title: string | null | undefined };
export function buildTvAgenda(rows: BookingInput[], showTitles: boolean) {
  return Array.from(new Map(rows.map(row => [row.id, {
    id: row.id, day: row.day, time: row.time?.slice(0, 5) ?? null, kind: row.kind,
    title: showTitles ? (row.title?.trim() || row.kind) : row.kind,
    ...(showTitles && row.client ? { client: row.client } : {}),
  } satisfies TvBooking])).values()).sort((a, b) =>
    a.day.localeCompare(b.day) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title));
}

export async function readTvCalendar(service: TvService, prefs: TvPreferences, now = new Date()) {
  const today = formatBrisbaneDate(now);
  const end = format(addDays(parseISO(today), 6), "yyyy-MM-dd");
  const inRange = (day: string | null): day is string => Boolean(day && day >= today && day <= end);
  const workspace = TRUSHOT_WORKSPACE_ID;
  type TaskRow = { id: string; title: string; due_date: string | null; due_time: string | null; job: { client_id: string | null; due_date: string | null } };
  const taskQuery = () => service.from("website-job-tasks").select("id,title,due_date,due_time,job:website-jobs!inner(client_id,archived_at,due_date)")
    .eq("workspace_id", workspace).is("archived_at", null).is("job.archived_at", null);
  const [jobs, tasks, inheritedTasks, assets, events, flights, clients, outlook] = await Promise.all([
    service.from("website-jobs").select("id,title,client_id,shoot_date,shoot_time,due_date,due_time")
      .eq("workspace_id", workspace).is("archived_at", null)
      .or(`and(shoot_date.gte.${today},shoot_date.lte.${end}),and(due_date.gte.${today},due_date.lte.${end})`),
    taskQuery().gte("due_date", today).lte("due_date", end).returns<TaskRow[]>(),
    taskQuery().is("due_date", null).gte("job.due_date", today).lte("job.due_date", end).returns<TaskRow[]>(),
    service.from("website-campaign-assets").select("id,title,start_date,start_time,due_date,due_time,campaign:website-campaigns!inner(client_id,archived_at)")
      .eq("workspace_id", workspace).is("archived_at", null).is("campaign.archived_at", null)
      .or(`and(start_date.gte.${today},start_date.lte.${end}),and(due_date.gte.${today},due_date.lte.${end})`)
      .returns<Array<{ id: string; title: string; start_date: string | null; start_time: string | null; due_date: string | null; due_time: string | null; campaign: { client_id: string | null } }>>(),
    service.from("website-calendar-events").select("id,client_id,title,start_date,start_time,end_date,is_all_day,event_kind")
      .eq("workspace_id", workspace).lte("start_date", end).gte("end_date", today),
    service.from("website-flight-events").select("id,client_id,title,departure_date,departure_time,arrival_date,arrival_time,assignee_ids")
      .eq("workspace_id", workspace).lte("departure_date", end).gte("arrival_date", today),
    service.from("website-clients").select("id,name").eq("workspace_id", workspace),
    service.from("website-production-team").select("user_id").eq("workspace_id", workspace).eq("is_active", true).eq("is_primary_videographer", true).maybeSingle()
      .then(async ({ data, error }) => {
        if (error) throw error;
        if (!prefs.includeOutlook || !data?.user_id) return { owner: data?.user_id as string | undefined, events: [] as CalendarCustomEvent[] };
        const feed = await service.from("website-outlook-calendars").select("events").eq("workspace_id", workspace).eq("user_id", data.user_id).maybeSingle<{ events: CalendarCustomEvent[] }>();
        if (feed.error) throw feed.error;
        return { owner: data.user_id as string, events: feed.data?.events ?? [] };
      }),
  ]);
  if ([jobs, tasks, inheritedTasks, assets, events, flights, clients].some(result => result.error)) throw new Error("The TV calendar could not be read.");
  const names = new Map((clients.data ?? []).map(client => [client.id, client.name as string]));
  const client = (id?: string | null) => id ? names.get(id) : undefined;
  const rows: BookingInput[] = [];
  for (const row of jobs.data ?? []) {
    if (inRange(row.shoot_date)) rows.push({ id: `shoot:${row.id}`, day: row.shoot_date, time: row.shoot_time, title: row.title, kind: "Shoot", client: client(row.client_id) });
    if (inRange(row.due_date)) rows.push({ id: `delivery:${row.id}`, day: row.due_date, time: row.due_time, title: row.title, kind: "Job due", client: client(row.client_id) });
  }
  for (const row of [...(tasks.data ?? []), ...(inheritedTasks.data ?? [])]) {
    const day = row.due_date ?? row.job.due_date;
    if (inRange(day)) rows.push({ id: `task:${row.id}`, day, time: row.due_time, title: row.title, kind: "Task due", client: client(row.job.client_id) });
  }
  for (const row of assets.data ?? []) {
    if (inRange(row.start_date)) rows.push({ id: `asset-start:${row.id}`, day: row.start_date, time: row.start_time, title: row.title, kind: "Campaign starts", client: client(row.campaign.client_id) });
    if (inRange(row.due_date)) rows.push({ id: `asset-due:${row.id}`, day: row.due_date, time: row.due_time, title: row.title, kind: "Campaign due", client: client(row.campaign.client_id) });
  }
  for (const row of events.data ?? []) {
    rows.push({ id: `event:${row.id}`, day: row.start_date < today ? today : row.start_date, time: row.is_all_day || row.start_date < today ? null : row.start_time,
      title: row.title, kind: row.event_kind === "post" ? "Scheduled post" : "Event", client: client(row.client_id) });
  }
  for (const row of flights.data ?? []) {
    if (!outlook.owner || !row.assignee_ids?.includes(outlook.owner)) continue;
    if (inRange(row.departure_date)) rows.push({ id: `flight-out:${row.id}`, day: row.departure_date, time: row.departure_time, title: row.title, kind: "Flight departs", client: client(row.client_id) });
    if (inRange(row.arrival_date) && row.arrival_date !== row.departure_date) rows.push({ id: `flight-in:${row.id}`, day: row.arrival_date, time: row.arrival_time, title: row.title, kind: "Flight arrives", client: client(row.client_id) });
  }
  for (const row of outlook.events) {
    if (row.start_date > end || row.end_date < today) continue;
    rows.push({ id: `outlook:${row.id}`, day: row.start_date < today ? today : row.start_date, time: row.is_all_day || row.start_date < today ? null : row.start_time, title: row.title, kind: "Outlook event" });
  }
  return { today, bookings: buildTvAgenda(rows, prefs.showTitles) };
}
