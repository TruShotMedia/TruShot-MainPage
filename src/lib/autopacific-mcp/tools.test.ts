import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ sync: vi.fn(), revalidate: vi.fn() }));
vi.mock("@/lib/clickup/calendar-event-sync", () => ({ scheduleClickUpCalendarEventSync: mocks.sync }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

import { calendarServer, validateWindow } from "./tools";

const date = "2026-12-08";
const event = { title: "Camera check", location: null, start_date: date, end_date: date,
  start_time: "08:00", end_time: "09:00", is_all_day: false };
const id = "846cdddb-f3fa-4f70-aa55-b8bd8b9cd7e5";

it("validates an all-day, timed, and overnight window in Brisbane civil time", () => {
  expect(validateWindow(event)).toBeNull();
  expect(validateWindow({ ...event, start_time: "08:00:00", end_time: "08:00" })).toMatch(/finish/);
  expect(validateWindow({ ...event, start_time: "23:00", end_date: "2026-12-09", end_time: "01:00" })).toBeNull();
  expect(validateWindow({ ...event, is_all_day: true })).toMatch(/null/);
  expect(validateWindow({ ...event, is_all_day: true, start_time: null, end_time: null })).toBeNull();
});

it("runs the official HTTP MCP client and exposes scoped reads plus only two write tools", async () => {
  const rpc = vi.fn(async (method: string) => method === "website-mcp-calendar-list"
    ? { data: [{ ...event, kind: "event", id }], error: null }
    : { data: { id, kind: "event" }, error: null });
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const server = calendarServer({ rpc } as unknown as Parameters<typeof calendarServer>[0], "test-hash");
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await server.connect(transport);
    try { return await transport.handleRequest(request); }
    finally { await server.close(); }
  });
  const client = new Client({ name: "test", version: "1.0.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL("https://example.com/mcp"), { fetch }));
    const { tools } = await client.listTools();
    expect(tools.map(t => [t.name, t.annotations?.readOnlyHint])).toEqual([
      ["list_calendar_events", true], ["create_calendar_event", false], ["update_calendar_event", false],
    ]);
    const list = await client.callTool({ name: "list_calendar_events", arguments: { from: date, to: date } });
    expect(list.structuredContent).toMatchObject({ entries: [{ id }], timezone: "Australia/Brisbane" });
    const created = await client.callTool({ name: "create_calendar_event", arguments: { ...event, request_id: id } });
    expect(created.structuredContent).toMatchObject({ event: { id } });
    expect(rpc).toHaveBeenCalledWith("website-mcp-calendar-save", expect.objectContaining({ p_hash: "test-hash", p_id: id, p_expected: null }));
    expect(mocks.sync).toHaveBeenCalledOnce();
    const failed = await client.callTool({ name: "update_calendar_event", arguments: { ...event, id } });
    expect(failed.isError).toBe(true);
  } finally { await client.close(); }
});
