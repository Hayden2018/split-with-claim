"use client";

import { useEffect, useMemo, useState } from "react";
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
import type { Bill, ExchangeRates } from "@/lib/types";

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

const MOBILE_PIE_PROPS = {
  align: "center" as const,
  layout: "horizontal" as const,
  verticalAlign: "bottom" as const,
};

export function DashboardView() {
  const bills = useTripStore((s) => s.bills);
  const persons = useTripStore((s) => s.persons);
  const settlementCurrency = useTripStore((s) => s.exchangeRates.base);
  const exchangeRates = useTripStore((s) => s.exchangeRates);
  const [compactCharts, setCompactCharts] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const sync = () => setCompactCharts(media.matches);

    sync();
    media.addEventListener("change", sync);

    return () => media.removeEventListener("change", sync);
  }, []);

  const balances = useMemo(
    () => calculateNetBalances(bills, persons, exchangeRates),
    [bills, persons, exchangeRates],
  );

  const transfers = useMemo(() => simplifyDebts(balances), [balances]);

  // Total payments by payer (pie).
  const paymentsData = useMemo(() => {
    const map = new Map<string, number>();
    for (const bill of bills) {
      const amt = toSettlement(bill.amount, bill.currency, exchangeRates);
      map.set(bill.payerId, (map.get(bill.payerId) ?? 0) + amt);
    }
    return Array.from(map.entries()).map(([id, value]) => ({
      name: persons.find((p) => p.id === id)?.name ?? "Unknown",
      value: Math.round(value * 100) / 100,
    }));
  }, [bills, persons, exchangeRates]);

  // Total consumption by consumer (pie).
  const consumptionData = useMemo(() => {
    const map = new Map<string, number>();
    for (const bill of bills) {
      for (const consumer of bill.consumers) {
        const amt = toSettlement(consumer.share, bill.currency, exchangeRates);
        map.set(consumer.personId, (map.get(consumer.personId) ?? 0) + amt);
      }
    }
    return Array.from(map.entries()).map(([id, value]) => ({
      name: persons.find((p) => p.id === id)?.name ?? "Unknown",
      value: Math.round(value * 100) / 100,
    }));
  }, [bills, persons, exchangeRates]);

  // Daily consumption (stacked bar by person).
  const dailyConsumptionData = useMemo(() => {
    return buildDailyStackedData(bills, persons, exchangeRates, "consumption");
  }, [bills, persons, exchangeRates]);

  // Daily payments (stacked bar by payer).
  const dailyPaymentsData = useMemo(() => {
    return buildDailyStackedData(bills, persons, exchangeRates, "payment");
  }, [bills, persons, exchangeRates]);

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
            <ul className="list-disc list-inside space-y-2">
              {transfers.map((t, idx) => (
                <li key={idx} className="text-sm">
                  {formatTransfer(t, persons, settlementCurrency)}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Total Payments */}
        <Card>
          <CardHeader>
            <CardTitle>Total Payments by Payer</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={compactCharts ? 220 : 250}>
              <PieChart>
                <Pie
                  data={paymentsData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={compactCharts ? 60 : 80}
                  label={compactCharts ? false : (entry) => `${entry.name}: ${entry.value}`}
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
                <Legend {...(compactCharts ? MOBILE_PIE_PROPS : {})} />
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
            <ResponsiveContainer width="100%" height={compactCharts ? 220 : 250}>
              <PieChart>
                <Pie
                  data={consumptionData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={compactCharts ? 60 : 80}
                  label={compactCharts ? false : (entry) => `${entry.name}: ${entry.value}`}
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
                <Legend {...(compactCharts ? MOBILE_PIE_PROPS : {})} />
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
            <ResponsiveContainer width="100%" height={compactCharts ? 220 : 250}>
              <BarChart data={dailyConsumptionData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={compactCharts ? 10 : 12} />
                <YAxis hide={compactCharts} fontSize={12} />
                <Tooltip
                  formatter={(value) =>
                    formatCurrency(Number(value), settlementCurrency)
                  }
                />
                <Legend
                  verticalAlign="bottom"
                  wrapperStyle={{ fontSize: compactCharts ? 11 : 12 }}
                />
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
            <ResponsiveContainer width="100%" height={compactCharts ? 220 : 250}>
              <BarChart data={dailyPaymentsData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" fontSize={compactCharts ? 10 : 12} />
                <YAxis hide={compactCharts} fontSize={12} />
                <Tooltip
                  formatter={(value) =>
                    formatCurrency(Number(value), settlementCurrency)
                  }
                />
                <Legend
                  verticalAlign="bottom"
                  wrapperStyle={{ fontSize: compactCharts ? 11 : 12 }}
                />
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
    </div>
  );
}

/** Build stacked bar chart data: one row per date, one key per person. */
function buildDailyStackedData(
  bills: Bill[],
  persons: { id: string; name: string }[],
  exchangeRates: ExchangeRates,
  mode: "consumption" | "payment",
) {
  const byDate = new Map<string, Map<string, number>>();

  for (const bill of bills) {
    const date = bill.date;
    if (!byDate.has(date)) byDate.set(date, new Map());

    if (mode === "payment") {
      const amt = toSettlement(bill.amount, bill.currency, exchangeRates);
      const dateMap = byDate.get(date)!;
      dateMap.set(bill.payerId, (dateMap.get(bill.payerId) ?? 0) + amt);
    } else {
      for (const consumer of bill.consumers) {
        const amt = toSettlement(consumer.share, bill.currency, exchangeRates);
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
