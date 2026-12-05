import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

const { TV_SPOTIFY_CLIENT_ID: id, TV_SPOTIFY_CLIENT_SECRET: secret } = process.env;
if (!id?.trim() || !secret?.trim()) {
  console.error("Set TV_SPOTIFY_CLIENT_ID and TV_SPOTIFY_CLIENT_SECRET in your local environment first.");
  process.exit(1);
}
if (process.platform !== "darwin") {
  console.error("This setup helper puts the token on the macOS clipboard without printing it. Run it on your Mac.");
  process.exit(1);
}

const host = "127.0.0.1";
const port = 43891;
const redirect = `http://${host}:${port}/spotify/callback`;
const state = randomBytes(32).toString("base64url");
const authorize = new URL("https://accounts.spotify.com/authorize");
authorize.search = new URLSearchParams({
  client_id: id, response_type: "code", redirect_uri: redirect, scope: "user-read-playback-state", state, show_dialog: "true",
}).toString();

let accepted = false;
const server = createServer(async (request, response) => {
  const query = new URL(request.url, redirect);
  const send = (status, message) => {
    response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    response.end(message);
  };
  if (request.method !== "GET" || query.pathname !== "/spotify/callback" || request.headers.host !== `${host}:${port}`) return send(404, "Not found.");
  if (accepted || query.searchParams.get("state") !== state) return send(400, "Invalid or expired setup. Start the helper again.");
  accepted = true;
  try {
    const code = query.searchParams.get("code");
    if (!code) throw new Error();
    const result = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect }),
    });
    if (!result.ok) throw new Error();
    const body = await result.json();
    if (typeof body.refresh_token !== "string" || !body.refresh_token || !body.scope?.split(" ").includes("user-read-playback-state")) throw new Error();
    execFileSync("/usr/bin/pbcopy", [], { input: body.refresh_token, stdio: ["pipe", "ignore", "ignore"] });
    const message = "Spotify authorised. Paste the clipboard directly into TV_SPOTIFY_REFRESH_TOKEN in Vercel, then clear the clipboard.";
    send(200, message);
    console.log(message);
  } catch {
    send(400, "Spotify setup did not finish. Verify the app credentials, redirect URI and permission, then try again.");
    console.error("Spotify setup did not finish. No playback token was saved.");
    process.exitCode = 1;
  } finally {
    clearTimeout(timeout);
    server.close();
  }
});
const timeout = setTimeout(() => {
  console.error("Spotify authorisation timed out. Run the helper again when ready.");
  process.exitCode = 1;
  server.close();
}, 180_000);
server.on("error", () => {
  clearTimeout(timeout);
  console.error(`Could not listen on ${host}:${port}. Make sure that port is free, then try again.`);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log(`Open this Spotify authorisation link in the browser within three minutes:\n${authorize.href}`));
