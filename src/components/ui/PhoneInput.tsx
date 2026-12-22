"use client";

import { Input } from "@/ui/niniworks/form";
import React, { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  COUNTRY_CODES,
  formatNationalDigits,
  parsePhoneNumber,
} from "@/lib/phone-utils";

export interface PhoneInputProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  id?: string;
  name?: string;
}

/**
 * International/Indonesian phone input with country code selector and national digit grouping.
 */
export default function PhoneInput({
  value = "",
  onChange,
  placeholder = "812-3456-7890",
  disabled = false,
  required = false,
  className = "",
  id,
  name,
}: PhoneInputProps) {
  const parsed = parsePhoneNumber(value);
  const [selectedCountry, setSelectedCountry] = useState(parsed.countryCode);
  const [nationalInput, setNationalInput] = useState(
    formatNationalDigits(parsed.nationalDigits)
  );

  useEffect(() => {
    const p = parsePhoneNumber(value);
    setSelectedCountry(p.countryCode);
    setNationalInput(formatNationalDigits(p.nationalDigits));
  }, [value]);

  function handleCountryChange(newCode: string) {
    setSelectedCountry(newCode);
    const rawDigits = nationalInput.replace(/\D/g, "");
    if (!rawDigits) {
      onChange("");
    } else {
      onChange(`${newCode} ${formatNationalDigits(rawDigits)}`);
    }
  }

  function handleNationalChange(e: React.ChangeEvent<HTMLInputElement>) {
    const rawVal = e.target.value;

    if (rawVal.startsWith("+")) {
      const p = parsePhoneNumber(rawVal);
      setSelectedCountry(p.countryCode);
      const fmt = formatNationalDigits(p.nationalDigits);
      setNationalInput(fmt);
      onChange(p.nationalDigits ? `${p.countryCode} ${fmt}` : "");
      return;
    }

    let digits = rawVal.replace(/\D/g, "");
    if (digits.startsWith("0")) {
      digits = digits.replace(/^0+/, "");
    }

    const formatted = formatNationalDigits(digits);
    setNationalInput(formatted);

    if (!digits) {
      onChange("");
    } else {
      onChange(`${selectedCountry} ${formatted}`);
    }
  }

  return (
    <div
      className={`flex items-stretch min-w-0 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-2xs focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 overflow-hidden ${
        disabled ? "opacity-60 cursor-not-allowed" : ""
      } ${className}`}
    >
      <div className="relative shrink-0 w-[90px] sm:w-[100px] border-r border-line dark:border-slate-700 bg-canvas dark:bg-slate-800/80">
        <select
          value={selectedCountry}
          onChange={(e) => handleCountryChange(e.target.value)}
          disabled={disabled}
          className="w-full h-full px-2 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-transparent border-0 cursor-pointer focus:outline-none pr-5 truncate appearance-none"
          title="Pilih Kode Negara"
        >
          {COUNTRY_CODES.map((c) => (
            <option
              key={c.code}
              value={c.code}
              className="dark:bg-slate-800 text-ink dark:text-slate-200"
            >
              {c.iso} {c.code} · {c.name}
            </option>
          ))}
        </select>
        <div className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-subtle">
          <ChevronDown className="w-3 h-3" />
        </div>
      </div>

      <Input unstyled
        type="tel"
        id={id}
        name={name}
        value={nationalInput}
        onChange={handleNationalChange}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        className="flex-1 min-w-0 px-3 py-2 text-sm sm:text-xs font-mono tracking-wide text-ink dark:text-slate-100 placeholder-slate-400 bg-transparent border-0 focus:outline-none"
      />
    </div>
  );
}
