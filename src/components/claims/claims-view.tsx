"use client";

import { useState } from "react";
import { Sparkles, Check, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useTripStore } from "@/lib/store";
import { generateRecommendations } from "@/lib/optimizer";
import { toSettlement } from "@/lib/currency";
import { formatCurrency } from "@/lib/utils";
import type { Recommendation } from "@/lib/types";

export function ClaimsView() {
  const bills = useTripStore((s) => s.bills);
  const persons = useTripStore((s) => s.persons);
  const settlementCurrency = useTripStore((s) => s.exchangeRates.base);
  const exchangeRates = useTripStore((s) => s.exchangeRates);
  const applyRecommendations = useTripStore((s) => s.applyRecommendations);

  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [hasGenerated, setHasGenerated] = useState(false);
  const [activeTab, setActiveTab] = useState<"current" | "recommendations">("current");

  const personName = (id?: string) =>
    id ? (persons.find((p) => p.id === id)?.name ?? "Unknown") : "—";

  const handleGenerate = () => {
    const recs = generateRecommendations(bills, persons, exchangeRates);
    setRecommendations(recs);
    setHasGenerated(true);
    setActiveTab("recommendations");
    toast.success(`Generated ${recs.length} recommendations`);
  };

  const handleApply = () => {
    applyRecommendations(recommendations);
    toast.success("Recommendations applied (claim status unchanged)");
    setRecommendations([]);
    setHasGenerated(false);
  };

  // Only show recommendations for mutable bills (claimStatus === false).
  const visibleRecs = recommendations.filter((rec) => {
    const bill = bills.find((b) => b.id === rec.billId);
    return bill && !bill.claimStatus;
  });

  if (bills.length === 0) {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-semibold">Claim Optimization</h2>
        <EmptyState
          title="No bills to optimize"
          description="Add bills first, then generate a claim strategy."
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">Claim Optimization</h2>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "current" | "recommendations")}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <TabsList className="order-2 w-full sm:order-1 sm:w-fit">
            <TabsTrigger value="current" className="px-3 py-1.5">
              Current Claims
            </TabsTrigger>
            <TabsTrigger value="recommendations" className="px-3 py-1.5">
              Recommendations
              {hasGenerated && visibleRecs.length > 0 && (
                <Badge variant="secondary" className="ml-1.5 h-4 px-1 text-[10px]">
                  {visibleRecs.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
          <div className="order-1 flex flex-col gap-2 sm:order-2 sm:flex-row">
            <Button onClick={handleGenerate} variant="outline" className="w-full sm:w-auto">
              <Sparkles className="h-4 w-4" /> Generate Claim Strategy
            </Button>
            {visibleRecs.length > 0 && (
              <Button onClick={handleApply} className="w-full sm:w-auto">
                <Check className="h-4 w-4" /> Apply Recommendations
              </Button>
            )}
          </div>
        </div>

        <TabsContent value="current" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Current Claim Assignments</CardTitle>
            </CardHeader>
            <CardContent>
              {/* Mobile cards */}
              <div className="space-y-3 sm:hidden">
                {bills.map((bill) => {
                  const claimedSettlement = bill.claimedAmount
                    ? toSettlement(bill.claimedAmount, bill.claimedCurrency, exchangeRates)
                    : 0;
                  const amountSettlement = toSettlement(bill.amount, bill.currency, exchangeRates);

                  return (
                    <Card key={bill.id} size="sm">
                      <CardHeader className="gap-2">
                        <div className="flex items-start justify-between gap-3">
                          <CardTitle className="text-sm">{bill.name}</CardTitle>
                          {bill.claimStatus ? (
                            <Badge>
                              <Lock className="mr-1 h-3 w-3" /> Locked
                            </Badge>
                          ) : (
                            <Badge variant="outline">Open</Badge>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-2 text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Category</span>
                          <Badge variant="secondary">{bill.category}</Badge>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Amount</span>
                          <span className="text-right font-medium">
                            {formatCurrency(amountSettlement, settlementCurrency)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Claimer</span>
                          <span className="text-right font-medium">
                            {personName(bill.claimerId)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-muted-foreground">Claimed</span>
                          <span className="text-right font-medium">
                            {bill.claimedAmount != null
                              ? formatCurrency(claimedSettlement, settlementCurrency)
                              : "—"}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden rounded-md border sm:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Bill</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Amount</TableHead>
                      <TableHead>Claimer</TableHead>
                      <TableHead>Claimed</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bills.map((bill) => {
                      const claimedSettlement = bill.claimedAmount
                        ? toSettlement(bill.claimedAmount, bill.claimedCurrency, exchangeRates)
                        : 0;
                      const amountSettlement = toSettlement(
                        bill.amount,
                        bill.currency,
                        exchangeRates,
                      );
                      return (
                        <TableRow key={bill.id}>
                          <TableCell className="font-medium">{bill.name}</TableCell>
                          <TableCell>
                            <Badge variant="secondary">{bill.category}</Badge>
                          </TableCell>
                          <TableCell>
                            {formatCurrency(amountSettlement, settlementCurrency)}
                          </TableCell>
                          <TableCell>{personName(bill.claimerId)}</TableCell>
                          <TableCell>
                            {bill.claimedAmount != null
                              ? formatCurrency(claimedSettlement, settlementCurrency)
                              : "—"}
                          </TableCell>
                          <TableCell>
                            {bill.claimStatus ? (
                              <Badge>
                                <Lock className="mr-1 h-3 w-3" /> Locked
                              </Badge>
                            ) : (
                              <Badge variant="outline">Open</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="recommendations" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Recommendations</CardTitle>
            </CardHeader>
            <CardContent>
              {visibleRecs.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  {hasGenerated
                    ? "No mutable bills to optimize. All claims are locked."
                    : 'Click "Generate Claim Strategy" to see recommendations.'}
                </p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-3 sm:hidden">
                    {visibleRecs.map((rec) => {
                      const bill = bills.find((item) => item.id === rec.billId);
                      if (!bill) return null;

                      return (
                        <Card key={rec.billId} size="sm">
                          <CardHeader className="gap-2">
                            <CardTitle className="text-sm">{bill.name}</CardTitle>
                          </CardHeader>
                          <CardContent className="space-y-2 text-sm">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-muted-foreground">Suggested claimer</span>
                              <span className="text-right font-medium">
                                {personName(rec.claimerId)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-muted-foreground">Suggested amount</span>
                              <span className="text-right font-medium">
                                {formatCurrency(rec.claimedAmount, settlementCurrency)}
                              </span>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden rounded-md border sm:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Bill</TableHead>
                          <TableHead>Suggested Claimer</TableHead>
                          <TableHead>Suggested Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {visibleRecs.map((rec) => {
                          const bill = bills.find((b) => b.id === rec.billId);
                          if (!bill) return null;
                          return (
                            <TableRow key={rec.billId}>
                              <TableCell className="font-medium">{bill.name}</TableCell>
                              <TableCell>{personName(rec.claimerId)}</TableCell>
                              <TableCell>
                                {formatCurrency(rec.claimedAmount, settlementCurrency)}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
              <p className="text-muted-foreground mt-2 text-xs">
                Applying recommendations updates claimer and claimed amount only. Claim status
                remains open until manually locked.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
