"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Copy,
  LayoutDashboard,
  Link2,
  Loader2,
  Receipt,
  Users,
  Settings,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { BillsView } from "@/components/bills/bills-view";
import { ParticipantsView } from "@/components/participants/participants-view";
import { SettingsView } from "@/components/settings/settings-view";
import { ClaimsView } from "@/components/claims/claims-view";
import { useTripStore } from "@/lib/store";
import { dbEnabled } from "@/lib/env";
import type { TripState } from "@/lib/types";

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
  const store = useTripStore();
  const [view, setView] = useState<ViewId>("dashboard");
  const [sharing, setSharing] = useState(false);
  const [copying, setCopying] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const isShared = pathname !== "/" && pathname.split("/").filter(Boolean).length === 1;

  const handleShare = async () => {
    setSharing(true);
    try {
      const payload: TripState = {
        persons: store.persons,
        bills: store.bills.map((bill) => ({ ...bill, receiptImage: undefined })),
        exchangeRates: store.exchangeRates,
      };
      const res = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const { uuid } = (await res.json()) as { uuid: string };
      toast.success("Sharable link created — redirecting…");
      router.push(`/${uuid}`);
    } catch (err) {
      console.error("[handleShare] failed:", err);
      toast.error("Failed to create sharable link");
      setSharing(false);
    }
  };

  const handleCopyShareLink = async () => {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Sharable link copied");
    } catch (err) {
      console.error("[handleCopyShareLink] failed:", err);
      toast.error("Failed to copy sharable link");
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col pb-18 md:pb-0">
      {/* Header */}
      <header className="bg-card border-b">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <h1 className="min-w-0 text-base font-semibold tracking-tight sm:text-lg">
            Split with Claim
          </h1>
          {dbEnabled && (
            <Button
              variant="outline"
              size="sm"
              onClick={isShared ? handleCopyShareLink : handleShare}
              disabled={sharing || copying}
              aria-label={isShared ? "Copy sharable link" : "Create sharable link"}
              className="shrink-0"
            >
              {isShared ? (
                <Copy className="h-4 w-4 sm:mr-1" />
              ) : sharing ? (
                <Loader2 className="h-4 w-4 animate-spin sm:mr-1" />
              ) : (
                <Link2 className="h-4 w-4 sm:mr-1" />
              )}
              <span className="sr-only sm:not-sr-only sm:inline">
                {isShared
                  ? copying
                    ? "Copying link…"
                    : "Copy Sharable Link"
                  : sharing
                    ? "Creating link…"
                    : "Create Sharable Link"}
              </span>
            </Button>
          )}
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 md:flex-row md:gap-6 md:py-6">
        {/* Desktop sidebar nav */}
        <nav className="hidden shrink-0 gap-1 md:flex md:w-48 md:flex-col md:overflow-visible">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setView(item.id)}
                aria-current={active ? "page" : undefined}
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

      <nav className="bg-card/95 supports-backdrop-filter:bg-card/80 fixed inset-x-0 bottom-0 z-40 border-t backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-7xl items-stretch px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-[11px] font-medium transition-colors",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
