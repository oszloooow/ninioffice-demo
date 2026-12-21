"use client";

import { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "./cn";
import { control, describedBy, FieldShell, type InputProps } from "./form";
import { sanitizeOtp } from "./input-rules";

export type PasswordInputProps = Omit<InputProps, "type">;

/** Isian password dengan tombol mata; tiap isian menyimpan keadaannya sendiri. */
export function PasswordInput({
  label,
  hint,
  error,
  wrapperClassName,
  className,
  id,
  required,
  disabled,
  ...props
}: PasswordInputProps) {
  const auto = useId();
  const fid = id ?? auto;
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <FieldShell
      id={fid}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative">
        <input
          id={fid}
          required={required}
          disabled={disabled}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fid, { hint, error })}
          className={cn(control, "pr-12", className)}
          {...props}
          type={visible ? "text" : "password"}
        />
        <button
          type="button"
          aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
          aria-controls={fid}
          disabled={disabled}
          onClick={() => setVisible(!visible)}
          className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-control text-ink-subtle hover:text-ink disabled:opacity-50"
        >
          <Icon aria-hidden className="h-5 w-5" />
        </button>
      </div>
    </FieldShell>
  );
}

/** Satu isian untuk kode 6 angka, bisa diisi otomatis dari SMS/email. */
export function OtpInput({
  value,
  onChange,
  error,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <FieldShell id={id} label="Kode OTP" error={error}>
      {/* Tanpa maxLength: tempelan berspasi harus masuk utuh dulu, baru disaring. */}
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(sanitizeOtp(e.target.value))}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { error })}
        className={cn(control, "text-center text-lg tracking-[0.4em] tabular-nums md:text-lg")}
      />
    </FieldShell>
  );
}
