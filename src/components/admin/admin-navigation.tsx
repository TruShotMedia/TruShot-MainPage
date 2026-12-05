"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  ChevronRight,
  CircleDollarSign,
  ClipboardList,
  Images,
  HeartHandshake,
  KanbanSquare,
  LayoutDashboard,
  LoaderCircle,
  Monitor,
  PackageOpen,
  PanelsTopLeft,
  ReceiptText,
  Rocket,
  UsersRound,
} from "lucide-react";

const groups = [
  { label: "Workspace", links: [["/admin/overview", "Overview", LayoutDashboard], ["/admin/requests", "Requests", Bell], ["/admin/pipeline", "Pipeline", KanbanSquare], ["/admin/ingreign", "INGREIGN", HeartHandshake]] },
  { label: "Operations", links: [["/admin/calendar", "Calendar", CalendarDays], ["/admin/campaigns", "Campaigns", Rocket], ["/admin/clients", "Clients", UsersRound], ["/admin/jobs", "Jobs", BriefcaseBusiness], ["/admin/tasks", "Tasks / Assets", ClipboardList]] },
  { label: "Displays", links: [["/admin/dining-room-tv", "Dining Room TV", Monitor]] },
  { label: "Website", links: [["/admin/website", "Website Elements", PanelsTopLeft], ["/admin/portfolio", "Portfolio", Images], ["/admin/pricing", "Pricing", PackageOpen], ["/admin/analytics", "Analytics", BarChart3]] },
  { label: "Business", links: [["/admin/invoices", "Invoices", ReceiptText], ["/admin/finance", "Finance & Tax", CircleDollarSign], ["/admin/finance/reports", "Tax Reports", BarChart3]] },
] as const;

function PendingIndicator() {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle className="nav-pending" size={14} aria-label="Loading page" /> : <ChevronRight className="nav-chevron" size={14} />;
}

export function AdminNavigation({ onNavigate, isOwner = false }: { onNavigate?: () => void; isOwner?: boolean } = {}) {
  const pathname = usePathname();
  return <nav className="admin-nav" aria-label="CRM navigation">
    {groups.filter(group => isOwner || group.label !== "Displays").map((group) => <div className="admin-nav-group" key={group.label}>
      <p>{group.label}</p>
      {group.links.map(([href, label, Icon]) => <Link key={href} href={href} className={pathname === href ? "is-active" : undefined} onClick={onNavigate}>
        <Icon size={17} strokeWidth={1.8} /><span>{label}</span><PendingIndicator />
      </Link>)}
    </div>)}
  </nav>;
}
