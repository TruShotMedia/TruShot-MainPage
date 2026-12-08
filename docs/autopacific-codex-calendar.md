# Connect Codex to the AutoPacific Videographer calendar

In Codex desktop, open **Settings → MCP servers → Add server**. Name it **AutoPacific Calendar**, choose **Streamable HTTP**, and enter:

```text
https://www.trushotmedia.com/api/mcp/autopacific
```

Save the server and restart if prompted. Select **Authenticate** beside the server, then use AutoPacific’s browser sign-in and authenticator. Review the calendar permissions and choose **Allow access**. Start a new Codex thread and try **“Show my AutoPacific shoots and calendar events over the next seven days.”** No Terminal, Outlook, feed URL, or plugin is required. See the [Codex MCP setup guide](https://developers.openai.com/codex/mcp).

## Scope

- Read the account’s assigned AutoPacific shoots, job/task deadlines, posts, calendar events, and flights. This view excludes imported Outlook events, other clients, notes, comments, and attachments.
- Create calendar events assigned to the account. Update the title, location or schedule of a regular event assigned solely to the account. Shared events, jobs, tasks, scheduled posts and flights are read-only. No deletion, reassignments or bulk writes.
- Dates and times are in Brisbane time. All-day end dates are inclusive. The normal CRM side effects for event changes, such as configured ClickUp syncing, still apply.
- Keep Codex set to prompt for write approvals if you want to review each edit. Use the connector only for approved work: calendar results are shown to Codex when a tool is used.
- Visit [AutoPacific → Codex connection](https://www.trushotmedia.com/autopacific/codex) and select **Disconnect Codex** to stop access. This does not change Outlook, AutoPacific sign-in or calendar records. One active Codex connection is supported; approving again replaces it. Sign in again after 30 days.

## Operational notes

Browser consent requires the AutoPacific videographer account, active portal and team access, and AAL2. The app accepts the known desktop Codex client metadata identity and its loopback callback only. It uses issuer-bound, short-lived one-time authorization codes with PKCE/S256, rotating refresh tokens, and access tokens scoped to one MCP resource. Only credential hashes are persisted. Supabase browser and anonymous roles have no grants to MCP tables or functions. Writes compare the latest event revision and lock the token grant during the transaction; a stable request ID prevents a create retry from duplicating an event.

The existing standalone development tool remains separate. No Outlook subscription credentials, calendar imports or export settings are accessed or modified by the direct connection.
