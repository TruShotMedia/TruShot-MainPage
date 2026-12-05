import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DiningRoomTvSettings } from "@/components/dining-room-tv/settings";
import { TV_PATH } from "@/lib/dining-room-tv";
import { tvOwner } from "@/lib/server/dining-room-tv-store";

export default async function Page() {
  if (!await tvOwner()) notFound();
  return <>
    <PageHeader eyebrow="Displays" title="Dining Room TV"
      description="Set up a private, always-on display for your photos and work calendar."
      actions={<a href={TV_PATH} target="_blank" rel="noopener noreferrer" className="admin-button"><ExternalLink size={16} /> Open TV display</a>} />
    <DiningRoomTvSettings />
  </>;
}
