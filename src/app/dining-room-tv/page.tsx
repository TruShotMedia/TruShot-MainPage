import type { Metadata, Viewport } from "next";
import { DiningRoomDisplay } from "@/components/dining-room-tv/display";

export const metadata: Metadata = {
  title: { absolute: "Dining Room TV" },
  description: "A private living-room display.",
  robots: { index: false, follow: false, noarchive: true },
  openGraph: null,
  twitter: null,
  applicationName: "Dining Room TV",
  keywords: [],
  alternates: { canonical: "/dining-room-tv" },
  icons: { icon: "/dining-room-tv-mark.svg", apple: "/dining-room-tv-mark.svg" },
  appleWebApp: { capable: true, title: "Dining Room TV", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#eaf6ff", width: "device-width", initialScale: 1 };
export default function Page() { return <DiningRoomDisplay />; }
