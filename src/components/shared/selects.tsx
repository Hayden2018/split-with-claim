"use client";

import {
  CATEGORIES,
  CURRENCIES,
  type Category,
  type Currency,
} from "@/lib/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface CategorySelectProps {
  value: Category;
  onChange: (value: Category) => void;
  id?: string;
}

export function CategorySelect({ value, onChange, id }: CategorySelectProps) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v as Category)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CATEGORIES.map((cat) => (
          <SelectItem key={cat} value={cat}>
            {cat}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface CurrencySelectProps {
  value: Currency;
  onChange: (value: Currency) => void;
  id?: string;
}

export function CurrencySelect({ value, onChange, id }: CurrencySelectProps) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v as Currency)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CURRENCIES.map((cur) => (
          <SelectItem key={cur} value={cur}>
            {cur}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
