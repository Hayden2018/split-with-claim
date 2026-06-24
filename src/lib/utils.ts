import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Currency } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Generate a RFC4122-ish UUID. Uses crypto.randomUUID when available. */
export function generateUUID(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback (non-cryptographic, but unique enough for local app).
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Format a number as a currency string, e.g. 1234.5 → "€1,234.50". */
export function formatCurrency(amount: number, currency: Currency): string {
  const symbol: Record<Currency, string> = {
    EUR: "€",
    USD: "$",
    GBP: "£",
    CHF: "CHF ",
    JPY: "¥",
    CNY: "CN¥",
    HKD: "HK$",
  };
  const decimals = currency === "JPY" ? 0 : 2;
  const formatted = Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = amount < 0 ? "-" : "";
  return `${sign}${symbol[currency]}${formatted}`;
}

/** Format an ISO date string (YYYY-MM-DD) to a readable label. */
export function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** Today's date as YYYY-MM-DD (local time). */
export function todayISO(): string {
  const d = new Date();
  const tzOffset = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tzOffset).toISOString().slice(0, 10);
}
