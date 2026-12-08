import { z } from "zod";
import { CATEGORIES, CURRENCIES } from "./types";

export const uuidSchema = z.string().uuid();

const categorySchema = z.enum(CATEGORIES);
const currencySchema = z.enum(CURRENCIES);

const categoryLimitsSchema = z.object({
  Meals: z.number().finite().min(0),
  Transport: z.number().finite().min(0),
  Accommodation: z.number().finite().min(0),
  Entertainment: z.number().finite().min(0),
  Miscellaneous: z.number().finite().min(0),
});

export const personLimitsSchema = z.object({
  limitMode: z.enum(["daily", "trip"]),
  categoryLimits: categoryLimitsSchema,
  limitCurrency: currencySchema,
});

export const personSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(120),
  limits: personLimitsSchema,
});

const consumerSchema = z.object({
  personId: z.string().min(1).max(128),
  share: z.number().finite().min(0),
});

export const billSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().min(1).max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: categorySchema,
  amount: z.number().finite().min(0),
  currency: currencySchema,
  receiptImage: z.string().max(2048).optional(),
  payerId: z.string().min(1).max(128),
  consumers: z.array(consumerSchema),
  claimerId: z.string().min(1).max(128).optional(),
  isNamedReceipt: z.boolean(),
  claimStatus: z.boolean(),
  claimedAmount: z.number().finite().min(0).optional(),
  claimedCurrency: currencySchema,
});

export const exchangeRatesSchema = z.object({
  base: currencySchema,
  rates: z.object({
    EUR: z.number().finite().positive(),
    USD: z.number().finite().positive(),
    GBP: z.number().finite().positive(),
    CHF: z.number().finite().positive(),
    JPY: z.number().finite().positive(),
    CNY: z.number().finite().positive(),
    HKD: z.number().finite().positive(),
  }),
});

export const tripStateSchema = z.object({
  persons: z.array(personSchema).max(200),
  bills: z.array(billSchema).max(2000),
  exchangeRates: exchangeRatesSchema,
});

export const tripOpsSchema = z.object({
  upsertBills: z.array(billSchema).max(500).optional(),
  deleteBillIds: z.array(z.string().min(1).max(128)).max(500).optional(),
  upsertPersons: z.array(personSchema).max(200).optional(),
  deletePersonIds: z.array(z.string().min(1).max(128)).max(200).optional(),
  exchangeRates: exchangeRatesSchema.optional(),
});
