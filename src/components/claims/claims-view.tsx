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
import { useTripStore } from "@/lib/store";
import { generateRecommendations } from "@/lib/optimizer";
import { toSettlement } from "@/lib/currency";
import { formatCurrency } from "@/lib/utils";
import type { Recommendation } from "@/lib/types";

export function ClaimsView() {
  const bills = useTripStore((s) => s.bills);
  const persons = useTripStore((s) => s.persons);
  const settlementCurrency = useTripStore((s) => s.settings.settlementCurrency);
  const exchangeRates = useTripStore((s) => s.exchangeRates);
  const applyRecommendations = useTripStore((s) => s.applyRecommendations);

  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [hasGenerated, setHasGenerated] = useState(false);

  const personName = (id?: string) =>
    id ? (persons.find((p) => p.id === id)?.name ?? "Unknown") : "—";

  const handleGenerate = () => {
    const recs = generateRecommendations(
      bills,
      persons,
      settlementCurrency,
      exchangeRates,
    );
    setRecommendations(recs);
    setHasGenerated(true);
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
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Claim Optimization</h2>
        <div className="flex gap-2">
          <Button onClick={handleGenerate} variant="outline">
            <Sparkles className="h-4 w-4" /> Generate Claim Strategy
          </Button>
          {visibleRecs.length > 0 && (
            <Button onClick={handleApply}>
              <Check className="h-4 w-4" /> Apply Recommendations
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Current Claim Assignments</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border">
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
                    ? toSettlement(
                        bill.claimedAmount,
                        bill.claimedCurrency,
                        settlementCurrency,
                        exchangeRates,
                      )
                    : 0;
                  const amountSettlement = toSettlement(
                    bill.amount,
                    bill.currency,
                    settlementCurrency,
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
                          ? formatCurrency(
                              claimedSettlement,
                              settlementCurrency,
                            )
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

      {/* Recommendations */}
      {hasGenerated && (
        <Card>
          <CardHeader>
            <CardTitle>Recommendations</CardTitle>
          </CardHeader>
          <CardContent>
            {visibleRecs.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                No mutable bills to optimize. All claims are locked.
              </p>
            ) : (
              <div className="rounded-md border">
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
                          <TableCell className="font-medium">
                            {bill.name}
                          </TableCell>
                          <TableCell>{personName(rec.claimerId)}</TableCell>
                          <TableCell>
                            {formatCurrency(
                              rec.claimedAmount,
                              settlementCurrency,
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="text-muted-foreground mt-2 text-xs">
              Applying recommendations updates claimer and claimed amount only.
              Claim status remains open until manually locked.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
