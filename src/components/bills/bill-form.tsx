/* eslint-disable react/no-unescaped-entities */
"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Plus, Trash2, Upload, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { CategorySelect, CurrencySelect } from "@/components/shared/selects";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTripStore } from "@/lib/store";
import {
  saveReceiptImage,
  getReceiptURL,
  deleteReceiptImage,
  isStorageAvailable,
} from "@/lib/storage";
import { todayISO, generateUUID, formatCurrency } from "@/lib/utils";
import type { Bill, Category, Currency } from "@/lib/types";

const consumerSchema = z.object({
  personId: z.string().min(1, "Select a person"),
  share: z.coerce.number().min(0, "Share must be ≥ 0"),
});

const billSchema = z
  .object({
    name: z.string().min(1, "Name is required"),
    date: z.string().min(1, "Date is required"),
    category: z.enum([
      "Meals",
      "Transport",
      "Accommodation",
      "Entertainment",
      "Miscellaneous",
    ]),
    amount: z.coerce.number().positive("Amount must be > 0"),
    currency: z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
    payerId: z.string().min(1, "Select a payer"),
    consumers: z.array(consumerSchema).min(1, "At least 1 consumer"),
    claimerId: z.string().optional(),
    isNamedReceipt: z.boolean(),
    claimedAmount: z.coerce.number().min(0).optional(),
    claimedCurrency: z.enum(["EUR", "USD", "GBP", "CHF", "JPY", "CNY", "HKD"]),
    claimStatus: z.boolean(),
  })
  .refine((data) => {
    const sum = data.consumers.reduce((acc, c) => acc + c.share, 0);
    return Math.abs(sum - data.amount) < 0.01;
  }, "Consumer shares must sum to the bill amount")
  .refine(
    (data) => !data.isNamedReceipt || data.claimerId === data.payerId,
    "Named receipts must have claimer = payer",
  );

type BillFormValues = z.input<typeof billSchema>;
type BillFormOutput = z.output<typeof billSchema>;

interface BillFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingBill?: Bill | null;
}

export function BillForm({ open, onOpenChange, editingBill }: BillFormProps) {
  const persons = useTripStore((s) => s.persons);
  const bills = useTripStore((s) => s.bills);
  const addBill = useTripStore((s) => s.addBill);
  const updateBill = useTripStore((s) => s.updateBill);
  const settlementCurrency = useTripStore((s) => s.exchangeRates.base);

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  // True when the user explicitly removed an existing receipt in the edit
  // dialog (so the old stored object should be cleaned up on submit).
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  // True while the form is submitting (receipt upload + store update). Keeps
  // the dialog buttons disabled and shows a spinner so the UI doesn't appear
  // frozen during async work.
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isEditing = !!editingBill;

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<BillFormValues, unknown, BillFormOutput>({
    resolver: zodResolver(billSchema),
    defaultValues: {
      name: "",
      date: todayISO(),
      category: "Meals",
      amount: 0,
      currency: settlementCurrency,
      payerId: "",
      consumers: [],
      claimerId: "",
      isNamedReceipt: false,
      claimedAmount: undefined,
      claimedCurrency: settlementCurrency,
      claimStatus: false,
    },
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "consumers",
  });

  const watchedAmount =
    (useWatch({ control, name: "amount" }) as number | undefined) ?? 0;
  const watchedCategory =
    (useWatch({ control, name: "category" }) as Category | undefined) ??
    "Meals";
  const watchedCurrency =
    (useWatch({ control, name: "currency" }) as Currency | undefined) ??
    settlementCurrency;
  const watchedIsNamed =
    (useWatch({ control, name: "isNamedReceipt" }) as boolean | undefined) ??
    false;
  const watchedPayerId =
    (useWatch({ control, name: "payerId" }) as string | undefined) ?? "";
  const watchedClaimerId =
    (useWatch({ control, name: "claimerId" }) as string | undefined) ?? "";
  const watchedClaimStatus =
    (useWatch({ control, name: "claimStatus" }) as boolean | undefined) ??
    false;
  const watchedClaimedCurrency =
    (useWatch({ control, name: "claimedCurrency" }) as Currency | undefined) ??
    settlementCurrency;
  const watchedConsumers =
    (useWatch({ control, name: "consumers" }) as
      | { personId?: string; share: number }[]
      | undefined) ?? [];

  const consumerSum = (watchedConsumers ?? []).reduce(
    (acc, c) => acc + (Number(c.share) || 0),
    0,
  );
  const sumDiff = Math.round((consumerSum - (Number(watchedAmount) || 0)) * 100) / 100;
  const sharesMatch = Math.abs(sumDiff) < 0.01;

  // Load editing bill into form.
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    if (open && editingBill) {
      reset({
        name: editingBill.name,
        date: editingBill.date,
        category: editingBill.category,
        amount: editingBill.amount,
        currency: editingBill.currency,
        payerId: editingBill.payerId,
        consumers: editingBill.consumers.map((c) => ({
          personId: c.personId,
          share: c.share,
        })),
        claimerId: editingBill.claimerId,
        isNamedReceipt: editingBill.isNamedReceipt,
        claimedAmount: editingBill.claimedAmount,
        claimedCurrency: editingBill.claimedCurrency,
        claimStatus: editingBill.claimStatus,
      });
      queueMicrotask(() => {
        if (cancelled) return;
        setReceiptFile(null);
        setReceiptRemoved(false);
        if (editingBill.receiptImage) {
          void getReceiptURL(editingBill.receiptImage).then((url) => {
            if (!cancelled) {
              setReceiptPreview(url);
            }
          });
        } else {
          setReceiptPreview(null);
        }
      });
    } else {
      reset({
        name: "",
        date: todayISO(),
        category: "Meals",
        amount: 0,
        currency: settlementCurrency,
        payerId: "",
        consumers: [],
        claimerId: "",
        isNamedReceipt: false,
        claimedAmount: undefined,
        claimedCurrency: settlementCurrency,
        claimStatus: false,
      });
      queueMicrotask(() => {
        if (cancelled) return;
        setReceiptFile(null);
        setReceiptPreview(null);
        setReceiptRemoved(false);
      });
    }

    return () => {
      cancelled = true;
    };
  }, [open, editingBill, reset, settlementCurrency]);

  // Named receipt: force claimerId = payerId.
  useEffect(() => {
    if (watchedIsNamed && watchedPayerId) {
      setValue("claimerId", watchedPayerId);
    }
  }, [watchedIsNamed, watchedPayerId, setValue]);

  // Auto-equal-split helper.
  const handleEqualSplit = () => {
    if (persons.length === 0 || watchedAmount <= 0) return;
    const share = watchedAmount / persons.length;
    setValue(
      "consumers",
      persons.map((p) => ({
        personId: p.id,
        share: Math.round(share * 100) / 100,
      })),
      { shouldValidate: true },
    );
  };

  const handleAddConsumer = () => {
    if (fields.length >= persons.length) return;
    append({ personId: "", share: 0 });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReceiptFile(file);
    setReceiptPreview(URL.createObjectURL(file));
    setReceiptRemoved(false);
  };

  const handleRemoveReceipt = () => {
    setReceiptFile(null);
    setReceiptPreview(null);
    setReceiptRemoved(true);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const onSubmit = async (values: BillFormOutput) => {
    setSubmitting(true);
    try {
      // Validate unique name.
      const duplicateName = bills.some(
        (b) =>
          b.name.toLowerCase() === values.name.toLowerCase() &&
          b.id !== editingBill?.id,
      );
      if (duplicateName) {
        toast.error("A bill with this name already exists");
        return;
      }

      // Handle receipt image upload.
      // Generate the bill id up front so the receipt's storage key matches the
      // bill's actual id (avoids a path/id mismatch for newly created bills).
      const billId = editingBill?.id ?? generateUUID();
      let receiptPath = editingBill?.receiptImage;
      if (receiptFile) {
        const savedPath = await saveReceiptImage(receiptFile, billId);
        if (savedPath) {
          receiptPath = savedPath;
        } else {
          toast.error("Receipt could not be saved");
          receiptPath = undefined;
        }
      } else if (receiptRemoved) {
        // User explicitly removed the existing receipt — purge the old object
        // (OPFS file or S3 object) and clear the stored path.
        if (editingBill?.receiptImage) {
          await deleteReceiptImage(editingBill.receiptImage);
        }
        receiptPath = undefined;
      }

      const billData: Omit<Bill, "id"> = {
        name: values.name.trim(),
        date: values.date,
        category: values.category as Category,
        amount: values.amount,
        currency: values.currency as Currency,
        receiptImage: receiptPath,
        payerId: values.payerId,
        consumers: values.consumers.map((c) => ({
          personId: c.personId,
          share: c.share,
        })),
        claimerId: values.claimerId,
        isNamedReceipt: values.isNamedReceipt,
        claimStatus: values.claimStatus,
        claimedAmount: values.claimedAmount,
        claimedCurrency: values.claimedCurrency as Currency,
      };

      if (isEditing && editingBill) {
        updateBill(editingBill.id, billData);
        toast.success("Bill updated");
      } else {
        addBill(billData, billId);
        toast.success("Bill added");
      }
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (persons.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>No participants</DialogTitle>
          </DialogHeader>
          <p className="text-muted-foreground text-sm">
            Add at least one participant in the Participants tab before creating
            a bill.
          </p>
          <DialogFooter>
            <Button onClick={() => onOpenChange(false)}>OK</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit Bill" : "Add New Expense"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* ── Left column ── */}
            <div className="space-y-4">
              {/* Name */}
              <div className="space-y-1.5">
                <Label htmlFor="name">Expense Name</Label>
                <Input
                  id="name"
                  {...register("name")}
                  placeholder="Team Dinner"
                />
                {errors.name && (
                  <p className="text-destructive text-xs">
                    {errors.name.message}
                  </p>
                )}
              </div>

              {/* Date & Category */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="date">Date</Label>
                  <Input id="date" type="date" {...register("date")} />
                  {errors.date && (
                    <p className="text-destructive text-xs">
                      {errors.date.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <CategorySelect
                    value={watchedCategory}
                    onChange={(v) =>
                      setValue("category", v, { shouldValidate: true })
                    }
                  />
                  {errors.category && (
                    <p className="text-destructive text-xs">
                      {errors.category.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Amount & Currency */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="amount">Amount</Label>
                  <Input
                    id="amount"
                    type="number"
                    step="0.01"
                    {...register("amount")}
                  />
                  {errors.amount && (
                    <p className="text-destructive text-xs">
                      {errors.amount.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Currency</Label>
                  <CurrencySelect
                    value={watchedCurrency}
                    onChange={(v) =>
                      setValue("currency", v, { shouldValidate: true })
                    }
                  />
                </div>
              </div>

              {/* Payer & Claimer */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Payer</Label>
                  <PersonSelect
                    value={watchedPayerId}
                    onChange={(v) =>
                      setValue("payerId", v, { shouldValidate: true })
                    }
                  />
                  {errors.payerId && (
                    <p className="text-destructive text-xs">
                      {errors.payerId.message}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label>Claimer</Label>
                  <PersonSelect
                    value={watchedClaimerId}
                    onChange={(v) =>
                      setValue("claimerId", v, { shouldValidate: true })
                    }
                    disabled={watchedIsNamed}
                    allowClear
                  />
                  {errors.claimerId && (
                    <p className="text-destructive text-xs">
                      {errors.claimerId.message}
                    </p>
                  )}
                </div>
              </div>

              {/* Named receipt */}
              <div className="flex items-start gap-3 rounded-md border p-3">
                <Switch
                  id="namedReceipt"
                  checked={watchedIsNamed}
                  onCheckedChange={(v) => setValue("isNamedReceipt", v)}
                />
                <div>
                  <Label htmlFor="namedReceipt" className="cursor-pointer">
                    Named Receipt
                  </Label>
                  <p className="text-muted-foreground text-xs">
                    Locks claimer to payer (receipt billed to a specific
                    person).
                  </p>
                </div>
              </div>

              {/* Receipt upload */}
              <div className="space-y-1.5">
                <Label>Receipt Image</Label>
                {receiptPreview ? (
                  <div className="relative inline-block max-w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={receiptPreview}
                      alt="Receipt preview"
                      className="max-h-40 max-w-full rounded-md border object-contain"
                    />
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon"
                      className="absolute top-1 right-1 h-6 w-6"
                      onClick={handleRemoveReceipt}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ) : isStorageAvailable() ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full sm:w-auto"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" /> Upload Receipt
                  </Button>
                ) : (
                  <p className="text-muted-foreground text-xs">
                    Receipt storage unavailable in this browser.
                  </p>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>
            </div>

            {/* ── Right column ── */}
            <div className="space-y-4">
              {/* Consumers */}
              <div className="space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <Label>Consumers</Label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1 sm:flex-none"
                      onClick={handleEqualSplit}
                      disabled={persons.length < 2}
                      hidden={persons.length < 2}
                    >
                      Equal Split
                    </Button>
                    {fields.length < persons.length && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="flex-1 sm:flex-none"
                        onClick={handleAddConsumer}
                      >
                        <Plus className="h-4 w-4" /> Add
                      </Button>
                    )}
                  </div>
                </div>
                {fields.map((field, idx) => {
                  const consumerIds = (watchedConsumers ?? [])
                    .map((c) => (c as { personId?: string }).personId)
                    .filter(Boolean) as string[];
                  const consumerPersonId =
                    (watchedConsumers?.[idx] as { personId?: string } | undefined)
                      ?.personId ?? "";
                  return (
                    <div
                      key={field.id}
                      className="space-y-3 rounded-md border p-3 sm:flex sm:items-center sm:gap-2 sm:space-y-0 sm:border-0 sm:p-0"
                    >
                      <PersonSelect
                        value={consumerPersonId}
                        onChange={(v) =>
                          setValue(`consumers.${idx}.personId`, v, {
                            shouldValidate: true,
                          })
                        }
                        excludeIds={consumerIds}
                      />
                      <div className="flex items-center gap-2 sm:w-auto">
                        <Input
                          type="number"
                          step="0.01"
                          className="min-w-0 flex-1 sm:w-24 sm:flex-none"
                          placeholder="Share"
                          {...register(`consumers.${idx}.share`)}
                        />
                        <span className="text-muted-foreground shrink-0 text-xs">
                          {watchedCurrency}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="shrink-0"
                          onClick={() => remove(idx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {errors.consumers && (
                  <p className="text-destructive text-xs">
                    {typeof errors.consumers.message === "string"
                      ? errors.consumers.message
                      : "Consumer shares must sum to the bill amount"}
                  </p>
                )}
                {(watchedConsumers?.length ?? 0) > 0 && (
                  <div
                    className={
                      sharesMatch
                        ? "text-muted-foreground flex items-center justify-between text-xs"
                        : "text-destructive flex items-center justify-between text-xs font-medium"
                    }
                  >
                    <span>
                      Sum: {formatCurrency(consumerSum, watchedCurrency)}
                      {" / "}
                      {formatCurrency(
                        Number(watchedAmount) || 0,
                        watchedCurrency,
                      )}
                    </span>
                    {sharesMatch ? (
                      <span>✓ Balanced</span>
                    ) : (
                      <span>
                        {sumDiff > 0 ? "Over" : "Under"} by{" "}
                        {formatCurrency(Math.abs(sumDiff), watchedCurrency)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Claim amount & currency */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="claimedAmount">Claimed Amount</Label>
                  <Input
                    id="claimedAmount"
                    type="number"
                    step="0.01"
                    {...register("claimedAmount")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Claimed Currency</Label>
                  <CurrencySelect
                    value={watchedClaimedCurrency}
                    onChange={(v) =>
                      setValue("claimedCurrency", v, {
                        shouldValidate: true,
                      })
                    }
                  />
                </div>
              </div>

              {/* Lock claim */}
              <div className="flex items-start gap-3 rounded-md border p-3">
                <Checkbox
                  id="claimStatus"
                  checked={watchedClaimStatus}
                  onCheckedChange={(v) =>
                    setValue("claimStatus", v === true, {
                      shouldValidate: true,
                    })
                  }
                />
                <div>
                  <Label htmlFor="claimStatus" className="cursor-pointer">
                    Lock Claim
                  </Label>
                  <p className="text-muted-foreground text-xs">
                    Marks this bill's claim as officially submitted. Locked
                    claims are immutable by the optimizer.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? "Save Changes" : "Add Bill"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Inline person selector used within the form. */
function PersonSelect({
  value,
  onChange,
  disabled,
  allowClear,
  excludeIds,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  allowClear?: boolean;
  excludeIds?: string[];
}) {
  const persons = useTripStore((s) => s.persons);
  const nameById = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of persons) map[p.id] = p.name;
    return map;
  }, [persons]);
  const excludeSet = React.useMemo(
    () => new Set((excludeIds ?? []).filter((id) => id !== value)),
    [excludeIds, value],
  );
  const filteredPersons = React.useMemo(
    () => persons.filter((p) => !excludeSet.has(p.id)),
    [persons, excludeSet],
  );
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v ?? "")}
      disabled={disabled}
    >
      <SelectTrigger className="w-full min-w-0 flex-1">
        <SelectValue placeholder="Select person">
          {(val: string | null) => (val ? (nameById[val] ?? val) : null)}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {allowClear && value ? (
          <SelectItem value="">&mdash; None &mdash;</SelectItem>
        ) : null}
        {filteredPersons.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
