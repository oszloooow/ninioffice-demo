"use client";

import React from "react";
import { isSafeAssetUrl } from "@/lib/asset-url";

export interface SignatureStampOverlayProps {
  stampUrl?: string;
  signatureUrl?: string;
  show?: boolean;
  align?: "center" | "left" | "right";
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Consistent 1:1 preview overlay for Company Stamp (left) + Signature (overlapping right of stamp)
 * matching the exported PDF layout.
 */
export default function SignatureStampOverlay({
  stampUrl,
  signatureUrl,
  show = true,
  align = "center",
  size = "md",
  className = "",
}: SignatureStampOverlayProps) {
  const sizeConfig =
    size === "sm"
      ? {
          box: "h-12",
          stamp: "h-10 w-10 -translate-x-4",
          sig: "h-9 w-16 translate-x-1",
        }
      : size === "lg"
        ? {
            box: "h-20",
            stamp: "h-16 w-16 -translate-x-5",
            sig: "h-14 w-24 translate-x-2",
          }
        : {
            box: "h-14",
            stamp: "h-12 w-12 -translate-x-5",
            sig: "h-12 w-20 translate-x-1.5",
          };

  const alignClass =
    align === "left"
      ? "justify-start pl-4"
      : align === "right"
        ? "justify-end pr-6"
        : "justify-center";

  const safeStamp =
    stampUrl && isSafeAssetUrl(stampUrl, { allowPdfDataUri: false })
      ? stampUrl
      : "";
  const safeSig =
    signatureUrl && isSafeAssetUrl(signatureUrl, { allowPdfDataUri: false })
      ? signatureUrl
      : "";

  const hasStamp = show && Boolean(safeStamp);
  const hasSig = show && Boolean(safeSig);

  return (
    <div
      className={`relative flex items-center ${alignClass} ${sizeConfig.box} select-none ${className}`}
    >
      {hasStamp && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeStamp}
          alt="Stempel Perusahaan"
          className={`absolute object-contain opacity-95 pointer-events-none ${sizeConfig.stamp}`}
        />
      )}
      {hasSig && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={safeSig}
          alt="Tanda Tangan"
          className={`relative z-10 object-contain pointer-events-none ${
            hasStamp
              ? sizeConfig.sig
              : sizeConfig.sig.replace(/translate-x-\S+/, "")
          }`}
        />
      )}
    </div>
  );
}
