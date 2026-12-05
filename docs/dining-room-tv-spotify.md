# Connect Spotify to Dining Room TV

This is optional and off until the server credentials are set. It displays track titles, artists and album covers on the unlocked TV while Spotify reports a public-session track is playing. It does not stream audio, control playback or store listening history. Because it follows your Spotify account, activity on other devices can also appear on the TV.

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create a personal app with **Web API** access. The owner of a Development Mode app needs Spotify Premium. If the listening account is different from the owner, add it to the app's allowlist in **Users Management**.
2. In the app's settings, register the exact redirect URI `http://127.0.0.1:43891/spotify/callback`.
3. On your Mac, add the app's Client ID and Client Secret as `TV_SPOTIFY_CLIENT_ID` and `TV_SPOTIFY_CLIENT_SECRET` in the untracked `.env.local`. From the repository run:

   ```sh
   node --env-file=.env.local scripts/connect-dining-tv-spotify.mjs
   ```

4. Open the link the helper prints and approve read-only playback access with the account the TV should follow. The helper copies the refresh token to your clipboard without printing it. Paste it into `TV_SPOTIFY_REFRESH_TOKEN` in the linked Vercel project's **Production** environment. Add `TV_SPOTIFY_CLIENT_ID` and `TV_SPOTIFY_CLIENT_SECRET` there too. Use **Secret** for the refresh token and client secret. Never add a `NEXT_PUBLIC_` prefix or share the values in chat. Clear the clipboard after pasting.
5. Deploy the updated app and refresh Dining Room TV. Start a track; a previously idle TV can take up to a minute to pick it up. While playing it checks roughly every 15 seconds. Skipping, pausing, losing the TV session or changing to a private session updates or hides the pill.

To disconnect, remove access for this app in your [Spotify account's Apps page](https://www.spotify.com/account/apps/). Remove the three environment values and redeploy to turn off polling entirely. Spotify refresh tokens issued to Developer Dashboard apps expire after six months; repeat the login to replace the token if the connection stops.
