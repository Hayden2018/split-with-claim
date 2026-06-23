"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CurrencySelect } from "@/components/shared/selects";
import { useTripStore } from "@/lib/store";
import { CURRENCIES, type Currency, type ExchangeRates } from "@/lib/types";
import { round2 } from "@/lib/currency";

export function SettingsView() {
  const exchangeRates = useTripStore((s) => s.exchangeRates);
  const settlementCurrency = useTripStore((s) => s.settings.settlementCurrency);
  const setSettlementCurrency = useTripStore((s) => s.setSettlementCurrency);
  const setExchangeRates = useTripStore((s) => s.setExchangeRates);
  const resetAll = useTripStore((s) => s.resetAll);

  const [rates, setRates] = useState<ExchangeRates>(exchangeRates);
  const [base, setBase] = useState<Currency>(exchangeRates.base);

  const handleBaseChange = (newBase: Currency) => {
    setBase(newBase);
    const newRates = { ...rates.rates };
    // Recompute rates relative to new base.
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
    toast.success("Exchange rates saved");
  };

  const handleSettlementChange = (currency: Currency) => {
    setSettlementCurrency(currency);
    toast.success(`Settlement currency set to ${currency}`);
  };

  const handleReset = () => {
    if (
      confirm(
        "This will delete ALL data (persons, bills, settings). Are you sure?",
      )
    ) {
      resetAll();
      toast.success("All data reset");
    }
  };

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold">Settings</h2>

      {/* Settlement currency */}
      <Card>
        <CardHeader>
          <CardTitle>Settlement Currency</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-4">
            <div className="space-y-1.5">
              <Label>Master currency for dashboard & settlement</Label>
              <CurrencySelect
                value={settlementCurrency}
                onChange={handleSettlementChange}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Exchange rates */}
      <Card>
        <CardHeader>
          <CardTitle>Exchange Rates</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>Base Currency</Label>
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

      {/* Danger zone */}
      <Card>
        <CardHeader>
          <CardTitle className="text-destructive">Danger Zone</CardTitle>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={handleReset}>
            Reset All Data
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
