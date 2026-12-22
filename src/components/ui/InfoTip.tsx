"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useState } from "react";
import { Info } from "lucide-react";

export interface InfoTipProps {
  text: string;
}

/**
 * Inline hover/click tooltip trigger using a Lucide Info icon.
 */
export function InfoTip({ text }: InfoTipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center align-middle ml-1">
      <Button variant="unstyled"
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        aria-label="Info"
        className="text-ink-subtle hover:text-accent-strong focus:outline-hidden cursor-pointer p-0.5"
      >
        <Info className="w-3.5 h-3.5" />
      </Button>
      {open && (
        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 w-56 sm:w-64 p-2.5 rounded-lg bg-slate-900 text-white text-[11px] leading-relaxed font-normal shadow-xl pointer-events-none text-left">
          {text}
        </span>
      )}
    </span>
  );
}

export default InfoTip;

/**
 * Reads an uploaded image or PDF File as a Data URL for preview or storage.
 */
export function readFileAsDataUrl(
  file: File
): Promise<{ dataUrl: string; name: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        dataUrl: String(reader.result || ""),
        name: file.name,
      });
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}
