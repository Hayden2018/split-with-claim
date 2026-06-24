"use client";

import { useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, Link2, Loader2, Upload } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CurrencySelect } from "@/components/shared/selects";
import { useTripStore } from "@/lib/store";
import {
  CURRENCIES,
  type Currency,
  type ExchangeRates,
  type TripState,
} from "@/lib/types";
import { round2 } from "@/lib/currency";

// ── Zod schema for import validation ──────────────────────────────

const personLimitsSchema = z.object({
  limitMode: z.enum(["daily", "trip"]),
  categoryLimits: z.record(
    z.enum([
      "Meals",
      "Transport",
      "Accommodation",
      "Entertainment",
      "Miscellaneous",
    ]),
    z.number().min(0),
  ),
  limitCurrency: z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
});

const personSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  limits: personLimitsSchema,
});

const consumerSchema = z.object({
  personId: z.string().min(1),
  share: z.number().min(0),
});

const billSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  date: z.string().min(1),
  category: z.enum([
    "Meals",
    "Transport",
    "Accommodation",
    "Entertainment",
    "Miscellaneous",
  ]),
  amount: z.number().positive(),
  currency: z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
  receiptImage: z.string().optional(),
  payerId: z.string().min(1),
  consumers: z.array(consumerSchema).min(1),
  claimerId: z.string().optional(),
  isNamedReceipt: z.boolean(),
  claimStatus: z.boolean(),
  claimedAmount: z.number().min(0).optional(),
  claimedCurrency: z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
});

const exchangeRatesSchema = z.object({
  base: z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
  rates: z.record(
    z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
    z.number().positive(),
  ),
});

const tripStateSchema: z.ZodType<TripState> = z.object({
  persons: z.array(personSchema),
  bills: z.array(billSchema),
  exchangeRates: exchangeRatesSchema,
});

// ── Component ─────────────────────────────────────────────────────

export function SettingsView() {
  const store = useTripStore();
  const exchangeRates = useTripStore((s) => s.exchangeRates);
  const setExchangeRates = useTripStore((s) => s.setExchangeRates);
  const resetAll = useTripStore((s) => s.resetAll);
  const replaceAll = useTripStore((s) => s.replaceAll);

  const router = useRouter();
  const pathname = usePathname();
  // Shared mode is active when the route is /{uuid} (a single top-level segment
  // that isn't the root "/").
  const isShared = pathname !== "/" && pathname.split("/").filter(Boolean).length === 1;

  const [sharing, setSharing] = useState(false);
  const [rates, setRates] = useState<ExchangeRates>(exchangeRates);
  const [base, setBase] = useState<Currency>(exchangeRates.base);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleBaseChange = (newBase: Currency) => {
    setBase(newBase);
    const newRates = { ...rates.rates };
    const oldBaseToNewBase = rates.rates[newBase];
    for (const cur of CURRENCIES) {
      newRates[cur] = round2(rates.rates[cur] / oldBaseToNewBase);
    }
    newRates[newBase] = 1;
    const updated = {
      base: newBase,
      rates: newRates as Record<Currency, number>,
    };
    setRates(updated);
  };

  const handleRateChange = (currency: Currency, value: number) => {
    setRates({
      ...rates,
      rates: { ...rates.rates, [currency]: value },
    });
  };

  const handleSaveRates = () => {
    setExchangeRates(rates);
    toast.success(`Exchange rates saved — base & settlement currency: ${base}`);
  };

  // ── Create sharable link ───────────────────────────────────────

  const handleShare = async () => {
    setSharing(true);
    try {
      const state = store;
      // Strip receipt image paths — images are browser-local (OPFS).
      const payload: TripState = {
        persons: state.persons,
        bills: state.bills.map((b) => ({ ...b, receiptImage: undefined })),
        exchangeRates: state.exchangeRates,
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

  const handleReset = () => {
    if (
      confirm(
        "This will delete all app data and reset the application. Are you sure?",
      )
    ) {
      resetAll();
      toast.success("All data reset");
    }
  };

  // ── Export ─────────────────────────────────────────────────────

  const handleExport = () => {
    const state = store;
    // Unlink all receipt images (strip paths to avoid broken references).
    const exportData: TripState = {
      persons: state.persons,
      bills: state.bills.map((b) => ({ ...b, receiptImage: undefined })),
      exchangeRates: state.exchangeRates,
    };
    const json = JSON.stringify(exportData, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `split-with-claim-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("App state exported");
  };

  // ── Import ─────────────────────────────────────────────────────

  const handleImportClick = () => {
    fileInputRef.current?.click();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = JSON.parse(reader.result as string);

        // Validate structure with Zod.
        const parsed = tripStateSchema.safeParse(raw);
        if (!parsed.success) {
          const issues = parsed.error.issues
            .slice(0, 5)
            .map((i) => `  • ${i.path.join(".") || "(root)"}: ${i.message}`)
            .join("\n");
          toast.error(`Invalid import file:\n${issues}`);
          return;
        }

        const data = parsed.data;

        // Additional sanity checks.
        if (!Array.isArray(data.persons)) {
          toast.error("Invalid import: persons must be an array");
          return;
        }
        if (!Array.isArray(data.bills)) {
          toast.error("Invalid import: bills must be an array");
          return;
        }

        // Cross-reference validation: person IDs in bills must exist.
        const personIds = new Set(data.persons.map((p) => p.id));
        for (const bill of data.bills) {
          if (!personIds.has(bill.payerId)) {
            toast.error(
              `Bill "${bill.name}" references unknown payer ID: ${bill.payerId}`,
            );
            return;
          }
          if (bill.claimerId && !personIds.has(bill.claimerId)) {
            toast.error(
              `Bill "${bill.name}" references unknown claimer ID: ${bill.claimerId}`,
            );
            return;
          }
          for (const c of bill.consumers) {
            if (!personIds.has(c.personId)) {
              toast.error(
                `Bill "${bill.name}" references unknown consumer ID: ${c.personId}`,
              );
              return;
            }
          }
        }

        if (
          !confirm(
            `This will replace all current data. Are you sure?\nImport: ${data.persons.length} persons, ${data.bills.length} bills`,
          )
        ) {
          return;
        }

        replaceAll(data);
        toast.success(
          `Imported ${data.persons.length} persons and ${data.bills.length} bills`,
        );
      } catch {
        toast.error("Failed to parse import file — invalid JSON");
      }
    };
    reader.readAsText(file);

    // Reset input so the same file can be re-imported.
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ── Render ─────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Settings</h2>

      {/* Exchange rates (settlement currency tied to base) */}
      <Card>
        <CardHeader>
          <CardTitle>Exchange Rates</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-muted-foreground text-sm">
            The base currency also serves as the settlement currency for the
            dashboard.
          </p>

          <div className="space-y-1.5">
            <Label>Settlement Currency</Label>
            <CurrencySelect value={base} onChange={handleBaseChange} />
          </div>

          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">1 {base} equals:</p>
            {CURRENCIES.filter((c) => c !== base).map((cur) => (
              <div key={cur} className="flex items-center gap-2">
                <Label className="w-16 text-sm">{cur}</Label>
                <Input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={rates.rates[cur]}
                  onChange={(e) =>
                    handleRateChange(cur, parseFloat(e.target.value) || 0)
                  }
                  className="w-40"
                />
              </div>
            ))}
            <div className="flex items-center gap-2">
              <Label className="w-16 text-sm">{base}</Label>
              <Input type="number" value={1} disabled className="w-40" />
            </div>
          </div>

          <Button onClick={handleSaveRates}>Save Exchange Rates</Button>
        </CardContent>
      </Card>

      {/* Data import / export */}
      <Card>
        <CardHeader>
          <CardTitle>Data</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-4">
            <Button variant="outline" onClick={handleExport}>
              <Download className="mr-1 h-4 w-4" /> Export State
            </Button>
            {!isShared && (
              <Button variant="outline" onClick={handleImportClick}>
                <Upload className="mr-1 h-4 w-4" /> Import State
              </Button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={handleImportFile}
            />
            {/* Create sharable link — hidden once already on a shared trip. */}
            {!isShared && (
              <Button variant="outline" onClick={handleShare} disabled={sharing}>
                {sharing ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Link2 className="mr-1 h-4 w-4" />
                )}
                {sharing ? "Creating link…" : "Create Sharable Link"}
              </Button>
            )}
          </div>
          {isShared && (
            <p className="text-muted-foreground text-sm">
              You are viewing a shared trip. Changes sync automatically to
              everyone with this link.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Reset — standalone, no card. Hidden on shared trips. */}
      {!isShared && (
        <Button
          className="bg-red-600 text-white hover:bg-red-700"
          onClick={handleReset}
        >
          Reset All Data
        </Button>
      )}
    </div>
  );
}
