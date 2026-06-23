"use client";

import { useState } from "react";
import {
  LayoutDashboard,
  Receipt,
  Users,
  Settings,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { BillsView } from "@/components/bills/bills-view";
import { ParticipantsView } from "@/components/participants/participants-view";
import { SettingsView } from "@/components/settings/settings-view";
import { ClaimsView } from "@/components/claims/claims-view";

type ViewId = "dashboard" | "bills" | "participants" | "claims" | "settings";

const NAV_ITEMS: {
  id: ViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "bills", label: "Bills", icon: Receipt },
  { id: "participants", label: "Participants", icon: Users },
  { id: "claims", label: "Claims", icon: Sparkles },
  { id: "settings", label: "Settings", icon: Settings },
];

export function AppShell() {
  const [view, setView] = useState<ViewId>("dashboard");

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      {/* Header */}
      <header className="bg-card border-b">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <h1 className="text-lg font-semibold tracking-tight">
            Split with Claim
          </h1>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 md:flex-row">
        {/* Sidebar nav */}
        <nav className="flex shrink-0 gap-1 overflow-x-auto md:w-48 md:flex-col md:overflow-visible">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Main content */}
        <main className="min-w-0 flex-1">
          {view === "dashboard" && <DashboardView />}
          {view === "bills" && <BillsView />}
          {view === "participants" && <ParticipantsView />}
          {view === "claims" && <ClaimsView />}
          {view === "settings" && <SettingsView />}
        </main>
      </div>
    </div>
  );
}
