/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useState, useEffect } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { CurrencySelect } from "@/components/shared/selects";
import { EmptyState } from "@/components/shared/empty-state";
import { useTripStore, defaultLimits } from "@/lib/store";
import {
  CATEGORIES,
  type Category,
  type Currency,
  type Person,
} from "@/lib/types";
import { formatCurrency } from "@/lib/utils";
import { toSettlement } from "@/lib/currency";
import { calculateBudgetUsage, type BudgetMode } from "@/lib/budget";

export function ParticipantsView() {
  const persons = useTripStore((s) => s.persons);
  const bills = useTripStore((s) => s.bills);
  const removePerson = useTripStore((s) => s.removePerson);
  const settlementCurrency = useTripStore((s) => s.exchangeRates.base);
  const exchangeRates = useTripStore((s) => s.exchangeRates);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Person | null>(null);
  const [budgetMode, setBudgetMode] = useState<BudgetMode>("confirmed");

  const budgetData = calculateBudgetUsage(
    persons,
    bills,
    exchangeRates,
    budgetMode,
  );

  const handleAdd = () => {
    setEditingPerson(null);
    setFormOpen(true);
  };

  const handleEdit = (person: Person) => {
    setEditingPerson(person);
    setFormOpen(true);
  };

  const handleDelete = (person: Person) => {
    removePerson(person.id);
    toast.success("Participant removed");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-semibold">Participants</h2>
        <Button onClick={handleAdd} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Add Participant
        </Button>
      </div>

      {persons.length === 0 ? (
        <EmptyState
          icon={<Plus className="h-8 w-8" />}
          title="No participants"
          description="Add trip participants to start splitting expenses."
          action={
            <Button onClick={handleAdd}>
              <Plus className="h-4 w-4" /> Add Participant
            </Button>
          }
        />
      ) : (
        <>
          {/* Budget tracking */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-md border p-3 sm:justify-start sm:border-0 sm:p-0">
              <span
                className={`text-sm ${budgetMode === "confirmed" ? "font-semibold" : "text-muted-foreground"}`}
              >
                Confirmed
              </span>
              <Switch
                checked={budgetMode === "planned"}
                onCheckedChange={(v) =>
                  setBudgetMode(v ? "planned" : "confirmed")
                }
              />
              <span
                className={`text-sm ${budgetMode === "planned" ? "font-semibold" : "text-muted-foreground"}`}
              >
                Planned
              </span>
            </div>

            <div className="space-y-3 sm:hidden">
              {persons.map((person) => {
                const budget = budgetData.find((b) => b.personId === person.id);
                if (!budget) return null;

                return (
                  <Card key={person.id} size="sm">
                    <CardHeader className="gap-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <CardTitle className="text-sm">{person.name}</CardTitle>
                        </div>
                        <Badge variant="outline">{person.limits.limitMode}</Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-2">
                      {CATEGORIES.map((cat) => {
                        const categoryBudget = budget.categories[cat];
                        return (
                          <div
                            key={cat}
                            className="flex items-start justify-between gap-3 text-sm"
                          >
                            <span className="text-muted-foreground">{cat}</span>
                            <div className="text-right text-xs">
                              <div>
                                {formatCurrency(
                                  categoryBudget.consumed,
                                  settlementCurrency,
                                )}
                              </div>
                              <div className="text-muted-foreground">
                                / {formatCurrency(categoryBudget.limit, settlementCurrency)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </CardContent>
                    <CardFooter className="justify-between gap-3 text-sm">
                      <span className="font-medium">Total</span>
                      <div className="text-right text-xs font-medium">
                        <div>
                          {formatCurrency(budget.totalConsumed, settlementCurrency)}
                        </div>
                        <div className="text-muted-foreground">
                          / {formatCurrency(budget.totalLimit, settlementCurrency)}
                        </div>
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
                    <TableHead>Person</TableHead>
                    {CATEGORIES.map((cat) => (
                      <TableHead key={cat} className="text-right">
                        {cat}
                      </TableHead>
                    ))}
                    <TableHead className="text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {persons.map((person) => {
                    const budget = budgetData.find(
                      (b) => b.personId === person.id,
                    );
                    if (!budget) return null;
                    return (
                      <TableRow key={person.id}>
                        <TableCell className="font-medium">
                          {person.name}
                          <Badge variant="outline" className="ml-2">
                            {person.limits.limitMode}
                          </Badge>
                        </TableCell>
                        {CATEGORIES.map((cat) => {
                          const c = budget.categories[cat];
                          return (
                            <TableCell key={cat} className="text-right text-xs">
                              <div>
                                {formatCurrency(c.consumed, settlementCurrency)}
                              </div>
                              <div className="text-muted-foreground">
                                / {formatCurrency(c.limit, settlementCurrency)}
                              </div>
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-right text-xs font-medium">
                          <div>
                            {formatCurrency(
                              budget.totalConsumed,
                              settlementCurrency,
                            )}
                          </div>
                          <div className="text-muted-foreground">
                            /{" "}
                            {formatCurrency(
                              budget.totalLimit,
                              settlementCurrency,
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>

          {/* Person list with edit/delete */}
          <div className="space-y-3 sm:hidden">
            {persons.map((person) => (
              <Card key={person.id} size="sm">
                <CardHeader className="gap-2">
                  <div className="flex items-start justify-between gap-3">
                    <CardTitle className="text-sm">{person.name}</CardTitle>
                    <Badge variant="secondary">{person.limits.limitMode}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Limit currency</span>
                    <span className="font-medium">{person.limits.limitCurrency}</span>
                  </div>
                </CardContent>
                <CardFooter className="gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-1"
                    onClick={() => handleEdit(person)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="flex-1"
                    onClick={() => handleDelete(person)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </Button>
                </CardFooter>
              </Card>
            ))}
          </div>

          <div className="hidden rounded-md border sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Limit Mode</TableHead>
                  <TableHead>Limit Currency</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {persons.map((person) => (
                  <TableRow key={person.id}>
                    <TableCell className="font-medium">{person.name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {person.limits.limitMode}
                      </Badge>
                    </TableCell>
                    <TableCell>{person.limits.limitCurrency}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleEdit(person)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(person)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <PersonForm
        open={formOpen}
        onOpenChange={setFormOpen}
        editingPerson={editingPerson}
      />
    </div>
  );
}

interface PersonFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingPerson?: Person | null;
}

function PersonForm({ open, onOpenChange, editingPerson }: PersonFormProps) {
  const persons = useTripStore((s) => s.persons);
  const addPerson = useTripStore((s) => s.addPerson);
  const updatePerson = useTripStore((s) => s.updatePerson);
  const settlementCurrency = useTripStore((s) => s.exchangeRates.base);

  const [name, setName] = useState("");
  const [limitMode, setLimitMode] = useState<"daily" | "trip">("daily");
  const [limitCurrency, setLimitCurrency] =
    useState<Currency>(settlementCurrency);
  const [categoryLimits, setCategoryLimits] = useState<
    Record<Category, number>
  >(defaultLimits(settlementCurrency).categoryLimits);

  // Sync form state whenever the dialog opens or editingPerson changes.
  useEffect(() => {
    if (open) {
      if (editingPerson) {
        setName(editingPerson.name);
        setLimitMode(editingPerson.limits.limitMode);
        setLimitCurrency(editingPerson.limits.limitCurrency);
        setCategoryLimits({ ...editingPerson.limits.categoryLimits });
      } else {
        setName("");
        setLimitMode("daily");
        setLimitCurrency(settlementCurrency);
        setCategoryLimits(defaultLimits(settlementCurrency).categoryLimits);
      }
    }
  }, [open, editingPerson, settlementCurrency]);

  const handleSubmit = () => {
    if (!name.trim()) {
      toast.error("Name is required");
      return;
    }
    const duplicate = persons.some(
      (p) =>
        p.name.toLowerCase() === name.trim().toLowerCase() &&
        p.id !== editingPerson?.id,
    );
    if (duplicate) {
      toast.error("A participant with this name already exists");
      return;
    }

    const limits = { limitMode, categoryLimits, limitCurrency };

    if (editingPerson) {
      updatePerson(editingPerson.id, { name: name.trim(), limits });
      toast.success("Participant updated");
    } else {
      addPerson(name.trim(), limits);
      toast.success("Participant added");
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingPerson ? "Edit Participant" : "Add Participant"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="personName">Name</Label>
            <Input
              id="personName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="John Doe"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Limit Mode</Label>
              <div className="flex gap-2">
                <Button
                  type="button"
                  className="flex-1"
                  variant={limitMode === "daily" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLimitMode("daily")}
                >
                  Daily
                </Button>
                <Button
                  type="button"
                  className="flex-1"
                  variant={limitMode === "trip" ? "default" : "outline"}
                  size="sm"
                  onClick={() => setLimitMode("trip")}
                >
                  Trip
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                {limitMode === "daily"
                  ? "Category limits reset each day."
                  : "Category limits apply across the whole trip."}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label>Limit Currency</Label>
              <CurrencySelect
                value={limitCurrency}
                onChange={setLimitCurrency}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Category Limits (in {limitCurrency})</Label>
            <p className="text-muted-foreground text-xs">
              Default 0 = no claim allowed for that category.
            </p>
            {CATEGORIES.map((cat) => (
              <div key={cat} className="space-y-1 rounded-md border p-3 sm:space-y-0 sm:border-0 sm:p-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2">
                  <Label className="text-sm sm:w-32">{cat}</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={categoryLimits[cat]}
                    onChange={(e) =>
                      setCategoryLimits({
                        ...categoryLimits,
                        [cat]: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="w-full sm:w-32"
                  />
                </div>
                <span className="text-muted-foreground text-xs sm:ml-[8.5rem]">
                  ≈{" "}
                  {formatCurrency(
                    toSettlement(
                      categoryLimits[cat],
                      limitCurrency,
                      useTripStore.getState().exchangeRates,
                    ),
                    settlementCurrency,
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit}>
            {editingPerson ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
