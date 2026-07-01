"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Pencil, Trash2, Search, Lock, Unlock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shared/empty-state";
import { BillForm } from "./bill-form";
import { useTripStore } from "@/lib/store";
import { deleteReceiptImage } from "@/lib/storage";
import { formatCurrency, formatDate } from "@/lib/utils";
import { toSettlement } from "@/lib/currency";
import { CATEGORIES } from "@/lib/types";
import type { Bill } from "@/lib/types";

const PAGE_SIZE = 10;

export function BillsView() {
  const bills = useTripStore((s) => s.bills);
  const persons = useTripStore((s) => s.persons);
  const removeBill = useTripStore((s) => s.removeBill);
  const toggleClaimStatus = useTripStore((s) => s.toggleClaimStatus);
  const settlementCurrency = useTripStore((s) => s.exchangeRates.base);
  const exchangeRates = useTripStore((s) => s.exchangeRates);

  const [formOpen, setFormOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  // Bill id currently being deleted (receipt cleanup is async). Used to show
  // a spinner on the delete button and prevent double-clicks.
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const personName = (id: string) =>
    persons.find((p) => p.id === id)?.name ?? "Unknown";

  const filtered = useMemo(() => {
    return bills
      .filter((b) => {
        // Search
        if (search && !b.name.toLowerCase().includes(search.toLowerCase()))
          return false;
        // Date range
        if (dateFrom && b.date < dateFrom) return false;
        if (dateTo && b.date > dateTo) return false;
        // Category
        if (
          selectedCategories.length > 0 &&
          !selectedCategories.includes(b.category)
        )
          return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [bills, search, dateFrom, dateTo, selectedCategories]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const paged = filtered.slice(
    currentPage * PAGE_SIZE,
    (currentPage + 1) * PAGE_SIZE,
  );

  const handleAdd = () => {
    setEditingBill(null);
    setFormOpen(true);
  };

  const handleEdit = (bill: Bill) => {
    setEditingBill(bill);
    setFormOpen(true);
  };

  const handleDelete = async (bill: Bill) => {
    setDeletingId(bill.id);
    try {
      if (bill.receiptImage) {
        await deleteReceiptImage(bill.receiptImage);
      }
      removeBill(bill.id);
      toast.success("Bill deleted");
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleClaim = (bill: Bill) => {
    toggleClaimStatus(bill.id);
    toast.success(
      bill.claimStatus ? "Claim unlocked" : "Claim locked (submitted)",
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">Bills</h2>
        <Button onClick={handleAdd}>
          <Plus className="h-4 w-4" /> Add New Expense
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Search bills..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            className="w-48 pl-8"
          />
        </div>
        <Input
          type="date"
          placeholder="From"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(0);
          }}
          className="w-40"
        />
        <Input
          type="date"
          placeholder="To"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(0);
          }}
          className="w-40"
        />
        <CategoryMultiSelect
          selected={selectedCategories}
          onChange={(cats) => {
            setSelectedCategories(cats);
            setPage(0);
          }}
        />
      </div>

      {bills.length === 0 ? (
        <EmptyState
          icon={<Plus className="h-8 w-8" />}
          title="No bills yet"
          description="Add your first expense to start tracking the trip."
          action={
            <Button onClick={handleAdd}>
              <Plus className="h-4 w-4" /> Add New Expense
            </Button>
          }
        />
      ) : (
        <>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Expense Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Payer</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Claim</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((bill) => {
                  const settlementAmount = toSettlement(
                    bill.amount,
                    bill.currency,
                    exchangeRates,
                  );
                  return (
                    <TableRow key={bill.id}>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(bill.date)}
                      </TableCell>
                      <TableCell className="font-medium">{bill.name}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{bill.category}</Badge>
                      </TableCell>
                      <TableCell>{personName(bill.payerId)}</TableCell>
                      <TableCell className="text-right">
                        <div>{formatCurrency(bill.amount, bill.currency)}</div>
                        {bill.currency !== settlementCurrency && (
                          <div className="text-muted-foreground text-xs">
                            ≈{" "}
                            {formatCurrency(
                              settlementAmount,
                              settlementCurrency,
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggleClaim(bill)}
                          title={
                            bill.claimStatus
                              ? "Claim locked (submitted)"
                              : "Claim open (click to lock)"
                          }
                        >
                          {bill.claimStatus ? (
                            <>
                              <Lock className="h-3 w-3" /> Locked
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3 w-3" /> Open
                            </>
                          )}
                        </Button>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleEdit(bill)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDelete(bill)}
                          disabled={deletingId === bill.id}
                        >
                          {deletingId === bill.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {pageCount > 1 && (
            <div className="flex items-center justify-between">
              <p className="text-muted-foreground text-sm">
                Page {currentPage + 1} of {pageCount} ({filtered.length} bills)
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage === 0}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= pageCount - 1}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <BillForm
        open={formOpen}
        onOpenChange={setFormOpen}
        editingBill={editingBill}
      />
    </div>
  );
}

function CategoryMultiSelect({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (cats: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close on click outside / loss of focus.
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const toggle = (cat: string) => {
    if (selected.includes(cat)) {
      onChange(selected.filter((c) => c !== cat));
    } else {
      onChange([...selected, cat]);
    }
  };

  const label =
    selected.length === 0
      ? "All Categories"
      : `Filtered: ${selected.join(", ")}`;

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(!open)}
        className="max-w-xs justify-start truncate"
        title={label}
      >
        {label}
      </Button>
      {open && (
        <div className="bg-popover absolute z-10 mt-1 w-48 rounded-md border p-2 shadow-md">
          {CATEGORIES.map((cat) => (
            <label
              key={cat}
              className="hover:bg-accent flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm"
            >
              <Checkbox
                checked={selected.includes(cat)}
                onCheckedChange={() => toggle(cat)}
              />
              {cat}
            </label>
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="mt-1 w-full"
            onClick={() => {
              onChange([]);
              setOpen(false);
            }}
          >
            Clear
          </Button>
        </div>
      )}
    </div>
  );
}
