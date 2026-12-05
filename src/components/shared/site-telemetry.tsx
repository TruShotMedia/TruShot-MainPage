"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";

function isPrivateDisplay(path: string | null) {
  return path === "/job-progress" || path?.startsWith("/job-progress/")
    || path === "/dining-room-tv" || path?.startsWith("/dining-room-tv/");
}

export function SiteTelemetry() {
  // The share link has a bearer token in its fragment. Never record this page.
  const path = usePathname();
  if (isPrivateDisplay(path)) return null;
  return <>
    <Analytics beforeSend={event => isPrivateDisplay(new URL(event.url, window.location.origin).pathname) ? null : event} />
    <SpeedInsights beforeSend={event => isPrivateDisplay(new URL(event.url, window.location.origin).pathname) ? null : event} />
  </>;
}
