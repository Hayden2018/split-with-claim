"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Unlock,
} from "lucide-react";
import { toast } from "sonner";
import { BillForm } from "./bill-form";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toSettlement } from "@/lib/currency";
import { deleteReceiptImage } from "@/lib/storage";
import { useTripStore } from "@/lib/store";
import { CATEGORIES, type Bill } from "@/lib/types";
import { cn, formatCurrency, formatDate } from "@/lib/utils";

const PAGE_SIZE = 10;

type SortKey = "date" | "amount";
type SortDir = "asc" | "desc";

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
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const personName = (id: string) => persons.find((p) => p.id === id)?.name ?? "Unknown";

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
    setPage(0);
  };

  const filtered = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;

    return bills
      .filter((bill) => {
        if (search && !bill.name.toLowerCase().includes(search.toLowerCase())) {
          return false;
        }
        if (dateFrom && bill.date < dateFrom) {
          return false;
        }
        if (dateTo && bill.date > dateTo) {
          return false;
        }
        if (selectedCategories.length > 0 && !selectedCategories.includes(bill.category)) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        if (sortKey === "amount") {
          const leftAmount = toSettlement(left.amount, left.currency, exchangeRates);
          const rightAmount = toSettlement(right.amount, right.currency, exchangeRates);
          return (leftAmount - rightAmount) * dir;
        }
        return left.date.localeCompare(right.date) * dir;
      });
  }, [bills, dateFrom, dateTo, search, selectedCategories, sortKey, sortDir, exchangeRates]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const paged = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const activeFilterCount =
    Number(Boolean(dateFrom)) + Number(Boolean(dateTo)) + Number(selectedCategories.length > 0);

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
    toast.success(bill.claimStatus ? "Claim unlocked" : "Claim locked (submitted)");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold">Bills</h2>
        <Button onClick={handleAdd} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" />
          <span className="sm:hidden">Add Expense</span>
          <span className="hidden sm:inline">Add New Expense</span>
        </Button>
      </div>

      <div className="hidden flex-wrap items-center gap-2 sm:flex">
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Search bills..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            className="w-48 pl-8"
          />
        </div>
        <Input
          type="date"
          placeholder="From"
          value={dateFrom}
          onChange={(event) => {
            setDateFrom(event.target.value);
            setPage(0);
          }}
          className="w-40"
        />
        <Input
          type="date"
          placeholder="To"
          value={dateTo}
          onChange={(event) => {
            setDateTo(event.target.value);
            setPage(0);
          }}
          className="w-40"
        />
        <CategoryMultiSelect
          selected={selectedCategories}
          onChange={(categories) => {
            setSelectedCategories(categories);
            setPage(0);
          }}
        />
      </div>

      <div className="space-y-2 sm:hidden">
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Search bills..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            className="w-full pl-8"
          />
        </div>
        <div className="rounded-md border">
          <button
            type="button"
            className="hover:bg-accent flex w-full items-center justify-between px-3 py-2 text-sm"
            onClick={() => setShowFilters((current) => !current)}
          >
            <span>More Filters</span>
            <span className="text-muted-foreground flex items-center gap-1 text-xs">
              {activeFilterCount > 0 && `${activeFilterCount} active`}
              {showFilters ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </span>
          </button>
          {showFilters && (
            <div className="space-y-2 border-t px-3 pt-2 pb-3">
              <Input
                type="date"
                placeholder="From"
                value={dateFrom}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  setPage(0);
                }}
                className="w-full"
              />
              <Input
                type="date"
                placeholder="To"
                value={dateTo}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  setPage(0);
                }}
                className="w-full"
              />
              <CategoryMultiSelect
                selected={selectedCategories}
                onChange={(categories) => {
                  setSelectedCategories(categories);
                  setPage(0);
                }}
                buttonClassName="w-full max-w-none"
              />
            </div>
          )}
        </div>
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
          <div className="space-y-3 sm:hidden">
            {paged.map((bill) => {
              const settlementAmount = toSettlement(bill.amount, bill.currency, exchangeRates);

              return (
                <Card key={bill.id} size="sm">
                  <CardHeader className="gap-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <CardTitle className="text-sm">{bill.name}</CardTitle>
                        <p className="text-muted-foreground text-xs">{formatDate(bill.date)}</p>
                      </div>
                      <Badge variant={bill.claimStatus ? "default" : "outline"}>
                        {bill.claimStatus ? "Locked" : "Open"}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Category</span>
                      <Badge variant="secondary">{bill.category}</Badge>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Payer</span>
                      <span className="text-right font-medium">{personName(bill.payerId)}</span>
                    </div>
                    <div className="flex items-start justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">Amount</span>
                      <div className="text-right font-medium">
                        <div>{formatCurrency(bill.amount, bill.currency)}</div>
                        {bill.currency !== settlementCurrency && (
                          <div className="text-muted-foreground text-xs font-normal">
                            ≈ {formatCurrency(settlementAmount, settlementCurrency)}
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                  <CardFooter className="gap-2">
                    <div className="flex w-full gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1"
                        onClick={() => handleEdit(bill)}
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex-1"
                        onClick={() => handleDelete(bill)}
                        disabled={deletingId === bill.id}
                      >
                        {deletingId === bill.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        Delete
                      </Button>
                    </div>
                  </CardFooter>
                </Card>
              );
            })}
          </div>

          <div className="hidden rounded-md border sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => toggleSort("date")}
                      className="flex cursor-pointer items-center gap-1"
                    >
                      Date
                      <SortIcon active={sortKey === "date"} dir={sortDir} />
                    </button>
                  </TableHead>
                  <TableHead>Expense Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Payer</TableHead>
                  <TableHead className="text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("amount")}
                      className="ml-auto flex cursor-pointer items-center gap-1"
                    >
                      Amount
                      <SortIcon active={sortKey === "amount"} dir={sortDir} />
                    </button>
                  </TableHead>
                  <TableHead>Claim</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paged.map((bill) => {
                  const settlementAmount = toSettlement(bill.amount, bill.currency, exchangeRates);

                  return (
                    <TableRow key={bill.id}>
                      <TableCell className="whitespace-nowrap">{formatDate(bill.date)}</TableCell>
                      <TableCell className="font-medium">{bill.name}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{bill.category}</Badge>
                      </TableCell>
                      <TableCell>{personName(bill.payerId)}</TableCell>
                      <TableCell className="text-right">
                        <div>{formatCurrency(bill.amount, bill.currency)}</div>
                        {bill.currency !== settlementCurrency && (
                          <div className="text-muted-foreground text-xs">
                            ≈ {formatCurrency(settlementAmount, settlementCurrency)}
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
                        <Button variant="ghost" size="icon" onClick={() => handleEdit(bill)}>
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

          {pageCount > 1 && (
            <div className="flex items-center justify-end">
              <Pagination pageCount={pageCount} currentPage={currentPage} onPageChange={setPage} />
            </div>
          )}
        </>
      )}

      <BillForm open={formOpen} onOpenChange={setFormOpen} editingBill={editingBill} />
    </div>
  );
}

function CategoryMultiSelect({
  selected,
  onChange,
  buttonClassName,
}: {
  selected: string[];
  onChange: (cats: string[]) => void;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);

    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  const toggle = (category: string) => {
    if (selected.includes(category)) {
      onChange(selected.filter((value) => value !== category));
      return;
    }

    onChange([...selected, category]);
  };

  const label = selected.length === 0 ? "All Categories" : `Filtered: ${selected.join(", ")}`;

  return (
    <div ref={containerRef} className="relative">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen((current) => !current)}
        className={cn("max-w-xs justify-start truncate", buttonClassName)}
        title={label}
      >
        {label}
      </Button>
      {open && (
        <div className="bg-popover absolute z-10 mt-1 w-full min-w-48 rounded-md border p-2 shadow-md sm:w-48">
          {CATEGORIES.map((category) => (
            <label
              key={category}
              className="hover:bg-accent flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm"
            >
              <Checkbox
                checked={selected.includes(category)}
                onCheckedChange={() => toggle(category)}
              />
              {category}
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

/** Sort indicator for table headers. */
function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) {
    return <ArrowUpDown className="text-muted-foreground h-3.5 w-3.5 opacity-60" />;
  }
  return dir === "asc" ? (
    <ArrowUp className="h-3.5 w-3.5" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5" />
  );
}
