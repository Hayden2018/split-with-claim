"use client";

import { useMemo } from "react";
import {
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { useTripStore } from "@/lib/store";
import { calculateNetBalances } from "@/lib/ledger";
import { simplifyDebts, formatTransfer } from "@/lib/settlement";
import { toSettlement } from "@/lib/currency";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Bill } from "@/lib/types";

const CHART_COLORS = [
  "#2563eb",
  "#16a34a",
  "#dc2626",
  "#ca8a04",
  "#9333ea",
  "#0891b2",
  "#db2777",
  "#65a30d",
];

export function DashboardView() {
  const bills = useTripStore((s) => s.bills);
  const persons = useTripStore((s) => s.persons);
  const settlementCurrency = useTripStore((s) => s.settings.settlementCurrency);
  const exchangeRates = useTripStore((s) => s.exchangeRates);

  const balances = useMemo(
    () =>
      calculateNetBalances(bills, persons, settlementCurrency, exchangeRates),
    [bills, persons, settlementCurrency, exchangeRates],
  );

  const transfers = useMemo(() => simplifyDebts(balances), [balances]);

  // Total payments by payer (pie).
  const paymentsData = useMemo(() => {
    const map = new Map<string, number>();
    for (const bill of bills) {
      const amt = toSettlement(
        bill.amount,
        bill.currency,
        settlementCurrency,
        exchangeRates,
      );
      map.set(bill.payerId, (map.get(bill.payerId) ?? 0) + amt);
    }
    return Array.from(map.entries()).map(([id, value]) => ({
      name: persons.find((p) => p.id === id)?.name ?? "Unknown",
      value: Math.round(value * 100) / 100,
    }));
  }, [bills, persons, settlementCurrency, exchangeRates]);

  // Total consumption by consumer (pie).
  const consumptionData = useMemo(() => {
    const map = new Map<string, number>();
    for (const bill of bills) {
      for (const consumer of bill.consumers) {
        const amt = toSettlement(
          consumer.share,
          bill.currency,
          settlementCurrency,
          exchangeRates,
        );
        map.set(consumer.personId, (map.get(consumer.personId) ?? 0) + amt);
      }
    }
    return Array.from(map.entries()).map(([id, value]) => ({
      name: persons.find((p) => p.id === id)?.name ?? "Unknown",
      value: Math.round(value * 100) / 100,
    }));
  }, [bills, persons, settlementCurrency, exchangeRates]);

  // Daily consumption (stacked bar by person).
  const dailyConsumptionData = useMemo(() => {
    return buildDailyStackedData(
      bills,
      persons,
      settlementCurrency,
      exchangeRates,
      "consumption",
    );
  }, [bills, persons, settlementCurrency, exchangeRates]);

  // Daily payments (stacked bar by payer).
  const dailyPaymentsData = useMemo(() => {
    return buildDailyStackedData(
      bills,
      persons,
      settlementCurrency,
      exchangeRates,
      "payment",
    );
  }, [bills, persons, settlementCurrency, exchangeRates]);

  if (bills.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-semibold">Dashboard</h2>
        <EmptyState
          title="No data to display"
          description="Add bills to see analytics and settlement breakdown."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">
        Dashboard{" "}
        <span className="text-muted-foreground text-sm font-normal">
          (in {settlementCurrency})
        </span>
      </h2>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Total Payments */}
        <Card>
          <CardHeader>
            <CardTitle>Total Payments by Payer</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie
                  data={paymentsData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={(entry) => `${entry.name}: ${entry.value}`}
                >
                  {paymentsData.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={CHART_COLORS[idx % CHART_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) =>
                    formatCurrency(Number(value), settlementCurrency)
                  }
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Total Consumption */}
        <Card>
          <CardHeader>
            <CardTitle>Total Consumption by Person</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <PieChart>
                <Pie
                  data={consumptionData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={(entry) => `${entry.name}: ${entry.value}`}
                >
                  {consumptionData.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={CHART_COLORS[idx % CHART_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) =>
                    formatCurrency(Number(value), settlementCurrency)
                  }
                />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Daily Consumption */}
        <Card>
          <CardHeader>
            <CardTitle>Daily Consumption</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={dailyConsumptionData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip
                  formatter={(value) =>
                    formatCurrency(Number(value), settlementCurrency)
                  }
                />
                <Legend />
                {persons.map((p, idx) => (
                  <Bar
                    key={p.id}
                    dataKey={p.name}
                    stackId="a"
                    fill={CHART_COLORS[idx % CHART_COLORS.length]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Daily Payments */}
        <Card>
          <CardHeader>
            <CardTitle>Daily Payments</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={dailyPaymentsData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={12} />
                <YAxis fontSize={12} />
                <Tooltip
                  formatter={(value) =>
                    formatCurrency(Number(value), settlementCurrency)
                  }
                />
                <Legend />
                {persons.map((p, idx) => (
                  <Bar
                    key={p.id}
                    dataKey={p.name}
                    stackId="a"
                    fill={CHART_COLORS[idx % CHART_COLORS.length]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Settlement Board */}
      <Card>
        <CardHeader>
          <CardTitle>Settlement Board</CardTitle>
        </CardHeader>
        <CardContent>
          {transfers.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              All settled up — no debts outstanding.
            </p>
          ) : (
            <ul className="space-y-2">
              {transfers.map((t, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between rounded-md border p-2 text-sm"
                >
                  <span>{formatTransfer(t, persons, settlementCurrency)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Build stacked bar chart data: one row per date, one key per person. */
function buildDailyStackedData(
  bills: Bill[],
  persons: { id: string; name: string }[],
  settlementCurrency: string,
  exchangeRates: Parameters<typeof toSettlement>[3],
  mode: "consumption" | "payment",
) {
  const byDate = new Map<string, Map<string, number>>();

  for (const bill of bills) {
    const date = bill.date;
    if (!byDate.has(date)) byDate.set(date, new Map());

    if (mode === "payment") {
      const amt = toSettlement(
        bill.amount,
        bill.currency,
        settlementCurrency as Parameters<typeof toSettlement>[1],
        exchangeRates,
      );
      const dateMap = byDate.get(date)!;
      dateMap.set(bill.payerId, (dateMap.get(bill.payerId) ?? 0) + amt);
    } else {
      for (const consumer of bill.consumers) {
        const amt = toSettlement(
          consumer.share,
          bill.currency,
          settlementCurrency as Parameters<typeof toSettlement>[1],
          exchangeRates,
        );
        const dateMap = byDate.get(date)!;
        dateMap.set(
          consumer.personId,
          (dateMap.get(consumer.personId) ?? 0) + amt,
        );
      }
    }
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, personMap]) => {
      const row: Record<string, string | number> = {
        date: formatDate(date),
      };
      for (const p of persons) {
        const val = personMap.get(p.id) ?? 0;
        row[p.name] = Math.round(val * 100) / 100;
      }
      return row;
    });
}
