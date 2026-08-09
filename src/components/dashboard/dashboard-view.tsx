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
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { useTripStore } from "@/lib/store";
import {
  formatTransfer,
  computeSettlementDetails,
  type SettlementDetailRow,
} from "@/lib/settlement";
import { toSettlement } from "@/lib/currency";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Bill, Currency, ExchangeRates, Person } from "@/lib/types";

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
  const [summaryOpen, setSummaryOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const sync = () => setCompactCharts(media.matches);

    sync();
    media.addEventListener("change", sync);

    return () => media.removeEventListener("change", sync);
  }, []);

  // Per-bill settlement breakdown used by the summary table.
  const settlementDetails = useMemo(
    () => computeSettlementDetails(bills, exchangeRates),
    [bills, exchangeRates],
  );

  // Only bills that actually move money between people are shown.
  const effectiveRows = useMemo(
    () =>
      settlementDetails
        .filter((row) => row.hasEffect)
        .sort((a, b) => a.date.localeCompare(b.date) || a.billName.localeCompare(b.billName)),
    [settlementDetails],
  );

  // Unordered pairs ("A vs B") that have any bilateral activity. Each pair is a
  // single column showing the net balance between the two people.
  const pairColumns = useMemo(() => {
    const seen = new Map<string, { aId: string; bId: string }>();
    for (const row of effectiveRows) {
      for (const edge of row.edges) {
        const [aId, bId] = [edge.fromId, edge.toId].sort((x, y) =>
          personName(persons, x).localeCompare(personName(persons, y)),
        );
        const key = pairKey(aId, bId);
        if (!seen.has(key)) {
          seen.set(key, { aId, bId });
        }
      }
    }
    return Array.from(seen.values());
  }, [effectiveRows, persons]);

  // Net total per canonical pair (positive → aId owes bId).
  const pairTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of effectiveRows) {
      for (const col of pairColumns) {
        const key = pairKey(col.aId, col.bId);
        totals.set(
          key,
          Math.round(((totals.get(key) ?? 0) + pairNet(row, col.aId, col.bId)) * 100) / 100,
        );
      }
    }
    return totals;
  }, [effectiveRows, pairColumns]);

  // Final column orientation: the person who nets owes goes on the left of the
  // "A → B" header, so the total for every pair is always plain (non-bracketed).
  const orientedColumns = useMemo(
    () =>
      pairColumns.map((col) => {
        const total = pairTotals.get(pairKey(col.aId, col.bId)) ?? 0;
        return total < 0 ? { aId: col.bId, bId: col.aId } : { aId: col.aId, bId: col.bId };
      }),
    [pairColumns, pairTotals],
  );

  // Oriented per-pair totals (always ≥ 0, shown plain in the footer).
  const orientedTotals = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of effectiveRows) {
      for (const col of orientedColumns) {
        const key = pairKey(col.aId, col.bId);
        totals.set(
          key,
          Math.round(((totals.get(key) ?? 0) + pairNet(row, col.aId, col.bId)) * 100) / 100,
        );
      }
    }
    return totals;
  }, [effectiveRows, orientedColumns]);

  // Final per-pair debts for the Settlement Board — identical to the summary
  // table totals, so the board and table always agree. Since each pair's total
  // is oriented to be non-negative, "aId owes bId" always follows the header.
  const boardDebts = useMemo(
    () =>
      orientedColumns
        .map((col) => ({
          fromId: col.aId,
          toId: col.bId,
          amount: orientedTotals.get(pairKey(col.aId, col.bId)) ?? 0,
        }))
        .filter((d) => d.amount > 0.0049)
        .sort((a, b) => b.amount - a.amount),
    [orientedColumns, orientedTotals],
  );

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
        <span className="text-muted-foreground text-sm font-normal">(in {settlementCurrency})</span>
      </h2>

      {/* Settlement Board */}
      <Card>
        <CardHeader>
          <CardTitle>Settlement Board</CardTitle>
          <CardAction>
            <Button variant="outline" size="sm" onClick={() => setSummaryOpen(true)}>
              Show Settlement Summary
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {boardDebts.length === 0 ? (
            <p className="text-muted-foreground text-sm">All settled up — no debts outstanding.</p>
          ) : (
            <ul className="list-inside list-disc space-y-2">
              {boardDebts.map((d, idx) => (
                <li key={idx} className="text-sm">
                  {formatTransfer(d, persons, settlementCurrency)}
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
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => formatCurrency(Number(value), settlementCurrency)} />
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
                    <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(value) => formatCurrency(Number(value), settlementCurrency)} />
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
                <Tooltip formatter={(value) => formatCurrency(Number(value), settlementCurrency)} />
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
                <Tooltip formatter={(value) => formatCurrency(Number(value), settlementCurrency)} />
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

      {/* Settlement Summary */}
      <Dialog open={summaryOpen} onOpenChange={setSummaryOpen}>
        <DialogContent className="sm:max-w-4xl md:max-w-5xl lg:max-w-6xl">
          <DialogHeader>
            <DialogTitle>Settlement Summary</DialogTitle>
            <DialogDescription>
              How each bill contributes to the bilateral balances between participants (in{" "}
              {settlementCurrency}). Bills with no effect on any balance are omitted.
            </DialogDescription>
          </DialogHeader>

          {effectiveRows.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              No outstanding settlements — every bill is fully reimbursed.
            </p>
          ) : (
            <div className="max-h-[65dvh] overflow-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Bill</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Payer</TableHead>
                    <TableHead className="text-right">Claimed</TableHead>
                    <TableHead>Claimer</TableHead>
                    {orientedColumns.map((col) => (
                      <TableHead
                        key={pairKey(col.aId, col.bId)}
                        className="text-right whitespace-nowrap"
                      >
                        {personName(persons, col.aId)} → {personName(persons, col.bId)}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {effectiveRows.map((row) => (
                    <TableRow key={row.billId}>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatDate(row.date)}
                      </TableCell>
                      <TableCell className="max-w-[14rem] truncate">{row.billName}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {formatCurrency(row.amount, settlementCurrency)}
                        {row.originalCurrency !== settlementCurrency && (
                          <span className="text-muted-foreground block text-xs">
                            ({formatCurrency(row.originalAmount, row.originalCurrency)})
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {personName(persons, row.payerId)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {row.claimedAmount > 0
                          ? formatCurrency(row.claimedAmount, settlementCurrency)
                          : "–"}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {row.claimedAmount > 0 && row.claimerId
                          ? personName(persons, row.claimerId)
                          : "–"}
                      </TableCell>
                      {orientedColumns.map((col) => {
                        const net = pairNet(row, col.aId, col.bId);
                        return (
                          <TableCell
                            key={pairKey(col.aId, col.bId)}
                            className="text-right whitespace-nowrap"
                          >
                            {net !== 0 ? formatNet(net, settlementCurrency) : "–"}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={6}>Total</TableCell>
                    {orientedColumns.map((col) => (
                      <TableCell
                        key={pairKey(col.aId, col.bId)}
                        className="text-right whitespace-nowrap"
                      >
                        {formatNet(
                          orientedTotals.get(pairKey(col.aId, col.bId)) ?? 0,
                          settlementCurrency,
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableFooter>
              </Table>
              <p className="text-muted-foreground mt-2 text-xs">
                Direction: a plain amount follows the arrow — the person on the left owes the person
                on the right (e.g. Alice → Bob). An amount in brackets means the opposite (e.g. Bob
                → Alice). Headers are ordered so the total is always plain.
              </p>
            </div>
          )}

          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function personName(persons: Person[], id: string): string {
  return persons.find((p) => p.id === id)?.name ?? id;
}

function pairKey(aId: string, bId: string): string {
  return `${aId}\u0000${bId}`;
}

/**
 * Net amount between a pair for one bill, following the "aId → bId" header.
 * Positive → `aId` owes `bId`; negative → `bId` owes `aId`.
 */
function pairNet(row: SettlementDetailRow, aId: string, bId: string): number {
  const ab = row.edges.find((e) => e.fromId === aId && e.toId === bId)?.amount ?? 0;
  const ba = row.edges.find((e) => e.fromId === bId && e.toId === aId)?.amount ?? 0;
  return ab - ba;
}

/** Format a net amount: positive = plain, negative = in brackets. */
function formatNet(amount: number, currency: Currency): string {
  return amount < 0 ? `(${formatCurrency(-amount, currency)})` : formatCurrency(amount, currency);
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
        dateMap.set(consumer.personId, (dateMap.get(consumer.personId) ?? 0) + amt);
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
