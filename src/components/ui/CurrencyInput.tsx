"use client";

import React, { useState } from "react";
import {
  formatCurrencyForBlur,
  formatCurrencyForFocus,
  parseCurrencyInput,
  sanitizeDecimalRaw,
} from "@/lib/currency-input";

export interface CurrencyInputProps {
  value: number | string | null | undefined;
  onChange: (val: number) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  autoFocus?: boolean;
}

/**
 * CurrencyInput displays raw digits with a comma decimal while focused,
 * and formats with Indonesian thousands separators (`id-ID`) on blur.
 */
export default function CurrencyInput({
  value,
  onChange,
  placeholder = "Rp 0",
  className = "",
  disabled = false,
  required = false,
  id,
  name,
  autoFocus,
}: CurrencyInputProps) {
  const [isFocused, setIsFocused] = useState(false);
  const numValue = parseCurrencyInput(value);
  const [rawText, setRawText] = useState("");

  function handleFocus() {
    setRawText(numValue > 0 ? formatCurrencyForFocus(numValue) : "");
    setIsFocused(true);
  }

  function handleBlur() {
    setIsFocused(false);
    const parsed = parseCurrencyInput(rawText);
    onChange(parsed);
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const sanitized = sanitizeDecimalRaw(e.target.value);
    setRawText(sanitized);
    onChange(parseCurrencyInput(sanitized));
  }

  const displayValue = isFocused
    ? rawText
    : numValue > 0
      ? formatCurrencyForBlur(numValue)
      : "";

  return (
    <input
      type="text"
      // nini-ignore: wrapper kompatibilitas CurrencyInput untuk form kit
      inputMode="decimal"
      id={id}
      name={name}
      disabled={disabled}
      required={required}
      autoFocus={autoFocus}
      value={displayValue}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
    />
  );
}
