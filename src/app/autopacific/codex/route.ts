import { getAutopacificAccountContext } from "@/lib/autopacific-mfa";
import { AUTOPACIFIC_CODEX_PATH, AUTOPACIFIC_LOGIN_EMAIL, autopacificMfaPath } from "@/lib/autopacific-access";
import { database, eligibleAccount, grantStatus, issueCode, revokeGrant } from "@/lib/autopacific-mcp/grants";
import { authorizeReturn, authorizeSchema, callback, parameters, privateHeaders, readBody, RESOURCE } from "@/lib/autopacific-mcp/protocol";
import { SITE_URL } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const esc = (value: string) => value.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const redirect = (destination: URL | string) => new Response(null, { status: 303,
  headers: { ...privateHeaders, Location: new URL(destination, SITE_URL).href } });

function page(title: string, content: string, status = 200) {
  // With no-referrer, browsers send Origin: null on form POSTs, which our same-origin check rejects.
  // Keep the origin on these form submissions but send no referrer to the Codex callback.
  return new Response(`<!doctype html><html lang="en-AU"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} | AutoPacific</title>
<style>
:root{color-scheme:dark;color:#edf5fa;background:#071017;font:16px/1.55 system-ui,sans-serif}
body{margin:0;padding:32px 16px;min-height:calc(100svh - 64px);display:grid;place-items:center}
main{box-sizing:border-box;width:min(100%,540px);padding:clamp(22px,6vw,42px);border:1px solid #283d4d;border-radius:18px;background:#111e29}
small{color:#a8c9dd;font-weight:650}h1{margin:10px 0 14px;font-size:clamp(1.65rem,4vw,2.1rem);line-height:1.15}
p,li{color:#bdceda}li+li{margin-top:.4em}ul{padding-left:20px}
form{display:flex;flex-wrap:wrap;gap:12px;padding-top:14px}button{font:inherit;font-weight:700;padding:.7em 1.1em;border-radius:8px;border:1px solid #6e9db8;cursor:pointer}
.primary{background:#9fd0e9;color:#071017}.secondary{background:transparent;color:#edf5fa}
a{color:#a5d7f1}a:focus-visible,button:focus-visible{outline:3px solid #c7eaff;outline-offset:3px}
code{display:block;overflow-wrap:anywhere;background:#071017;border-radius:8px;padding:12px;color:#dceefa}
</style><body><main><small>AutoPacific Group · Videographer calendar</small><h1>${esc(title)}</h1>${content}</main></body></html>`,
  { status, headers: { ...privateHeaders, "Referrer-Policy": "same-origin", "Content-Type": "text/html; charset=utf-8", "X-Frame-Options": "DENY",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' http://127.0.0.1:* http://localhost:*" } });
}

async function browserAccount(destination: string) {
  const account = await getAutopacificAccountContext();
  if (!account) return { response: redirect("/autopacific/login?" + new URLSearchParams({ next: destination })) };
  if (account.claims.email?.toLowerCase() !== AUTOPACIFIC_LOGIN_EMAIL)
    return { response: page("This connection is private", "<p>Only the AutoPacific videographer account can connect Codex.</p>", 403) };
  if (account.claims.aal !== "aal2") return { response: redirect(autopacificMfaPath(destination)) };
  const db = database();
  if (!await eligibleAccount(db, account.claims.sub))
    return { response: page("Calendar access unavailable", "<p>This account does not currently have Videographer calendar access.</p>", 403) };
  return { db, userId: account.claims.sub };
}

const bad = () => page("Start again in Codex", "<p>This connection request is incomplete or expired. Open Codex settings and select Authenticate again.</p>", 400);
const unavailable = () => page("Calendar connection unavailable", "<p>Try again in a moment. Your calendar and Outlook connections have not been changed.</p>", 503);

export async function GET(request: Request) {
  const input = new URL(request.url).searchParams;
  const isAuth = input.size !== 0;
  let decoded;
  try { decoded = isAuth ? authorizeSchema.safeParse(parameters(input)) : null; }
  catch { return bad(); }
  if (decoded && !decoded.success) return bad();
  const destination = decoded?.data ? authorizeReturn(decoded.data) : AUTOPACIFIC_CODEX_PATH;
  try {
    const account = await browserAccount(destination);
    if (account.response) return account.response;
    const active = await grantStatus(account.db, account.userId);
    if (!decoded) return page("Codex calendar connection",
      `<p>${active?.access_until ? "Codex is connected to your Videographer calendar." : "Codex is not connected."}</p>
      <p>Add this address as a Streamable HTTP server in Codex, then select Authenticate.</p><code>${esc(RESOURCE)}</code>
      ${active ? `<form method="post" action="${AUTOPACIFIC_CODEX_PATH}"><button class="secondary" name="action" value="disconnect">Disconnect Codex</button></form>` : ""}
      <p><a href="/autopacific">Back to AutoPacific</a></p>`);
    const hidden = Object.entries(decoded.data).map(([key, value]) => `<input type="hidden" name="${esc(key)}" value="${esc(value)}">`).join("");
    return page("Connect Codex to your calendar",
      `<p>Allow Codex to read your assigned AutoPacific shoots, deadlines, calendar events and flights, and to create or edit events assigned only to you.</p>
      <p>It cannot delete events, edit jobs or tasks, change shared events, or see imported Outlook events. Normal CRM sync still applies to new or edited events.</p>
      ${active ? "<p>Approving this request replaces your previous Codex connection.</p>" : ""}
      <form method="post" action="${AUTOPACIFIC_CODEX_PATH}">${hidden}<button class="primary" name="action" value="approve">Allow access</button>
      <button class="secondary" name="action" value="decline">Cancel</button></form>`);
  } catch { return unavailable(); }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== SITE_URL
    || !/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get("content-type") ?? ""))
    return page("Request blocked", "<p>Open this page on AutoPacific and try again.</p>", 403);
  let input;
  try { input = parameters(new URLSearchParams(await readBody(request, 4096))); }
  catch { return bad(); }
  const { action, ...fields } = input;
  try {
    if (action === "disconnect" && !Object.keys(fields).length) {
      const account = await browserAccount(AUTOPACIFIC_CODEX_PATH);
      if (account.response) return account.response;
      await revokeGrant(account.db, account.userId);
      return redirect(AUTOPACIFIC_CODEX_PATH);
    }
    if (action !== "approve" && action !== "decline") return bad();
    const decoded = authorizeSchema.safeParse(fields);
    if (!decoded.success) return bad();
    const account = await browserAccount(authorizeReturn(decoded.data));
    if (account.response) return account.response;
    if (action === "decline") return redirect(callback(decoded.data, { error: "access_denied" }));
    const code = await issueCode(account.db, account.userId, decoded.data);
    return redirect(callback(decoded.data, { code }));
  } catch { return unavailable(); }
}
