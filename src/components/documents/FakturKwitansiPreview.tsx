"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useState } from "react";
import { FileText, ReceiptText } from "lucide-react";
import SignatureStampOverlay from "@/components/documents/SignatureStampOverlay";
import { isSafeAssetUrl } from "@/lib/asset-url";
import {
  formatPdfCurrency,
  type FakturKwitansiDocumentData,
} from "@/lib/pdf/faktur-pdf";

export interface FakturKwitansiPreviewProps {
  data: FakturKwitansiDocumentData;
}

export default function FakturKwitansiPreview({
  data,
}: FakturKwitansiPreviewProps) {
  const [activePage, setActivePage] = useState<"KWITANSI" | "FAKTUR">(
    "KWITANSI"
  );

  const rawHeader = data.headerUrl || "/templates/demo-kop-header.svg";
  const rawFooter = data.footerUrl || "/templates/demo-kop-footer.svg";
  const headerUrl = isSafeAssetUrl(rawHeader, { allowPdfDataUri: false })
    ? rawHeader
    : "";
  const footerUrl = isSafeAssetUrl(rawFooter, { allowPdfDataUri: false })
    ? rawFooter
    : "";

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between bg-slate-100 p-1 rounded-xl gap-1">
        <Button variant="unstyled"
          type="button"
          onClick={() => setActivePage("KWITANSI")}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activePage === "KWITANSI"
              ? "bg-white text-accent-strong shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <ReceiptText className="w-3.5 h-3.5 shrink-0" />
          <span>Halaman 1: Kwitansi (Utama)</span>
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={() => setActivePage("FAKTUR")}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activePage === "FAKTUR"
              ? "bg-white text-accent-strong shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>Halaman 2: Faktur</span>
        </Button>
      </div>

      <div className="bg-slate-200 p-2.5 sm:p-4 rounded-2xl overflow-x-auto">
        <div className="w-full min-w-[500px] max-w-[650px] mx-auto bg-white text-ink shadow-md rounded-sm border border-slate-300 flex flex-col justify-between min-h-[750px] p-5 sm:p-8 text-xs relative font-sans leading-relaxed overflow-hidden">
          <div className="-mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-5">
            {headerUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={headerUrl}
                alt="Kop Surat"
                className="w-full h-auto max-h-20 object-contain block"
              />
            ) : (
              <div className="h-14 bg-gradient-to-r from-blue-700 to-amber-500 flex items-center px-6 text-white font-black text-sm">
                {data.bankAccountHolder || "PERUSAHAAN"}
              </div>
            )}
          </div>

          {activePage === "FAKTUR" ? (
            <div className="flex-1 space-y-4">
              <div className="flex justify-between items-start text-xs">
                <div>
                  <div className="text-ink-muted">Kepada Yth,</div>
                  <div className="font-bold text-ink uppercase">
                    {data.clientName}
                  </div>
                  <div className="text-ink-muted">Di -</div>
                  <div className="pl-4 text-ink font-semibold">
                    {data.clientAddressCity}
                  </div>
                </div>
                <div className="text-right text-slate-700">
                  {data.dateFormatted}
                </div>
              </div>

              <div className="text-center pt-1">
                <h2 className="text-base font-black tracking-widest uppercase">
                  F A K T U R
                </h2>
              </div>

              <div className="flex justify-between items-center text-xs font-bold pt-1">
                <div>
                  No :{" "}
                  <span className="font-mono">{data.invoiceNumber || "-"}</span>
                </div>
                <div>
                  PO : <span className="font-mono">{data.poNumber}</span>
                </div>
              </div>

              <div className="border-t border-b border-slate-800 pt-1 pb-1">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[11px] font-bold">
                      <th className="py-1 text-left w-8">No.</th>
                      <th className="py-1 text-left w-20">Banyaknya</th>
                      <th className="py-1 text-left">Nama Barang</th>
                      <th className="py-1 text-right w-24">H a r g a</th>
                      <th className="py-1 text-right w-28">J u m l a h</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.items.map((it) => (
                      <tr key={it.no} className="align-top">
                        <td className="py-1.5">{it.no}.</td>
                        <td className="py-1.5 font-mono">
                          {it.qty} {it.unit}
                        </td>
                        <td className="py-1.5 font-semibold text-ink">
                          {it.name}
                        </td>
                        <td className="py-1.5 text-right font-mono">
                          {formatPdfCurrency(it.price)}
                        </td>
                        <td className="py-1.5 text-right font-mono font-bold">
                          {formatPdfCurrency(it.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end pt-1">
                <div className="w-64 space-y-1 text-xs shrink-0">
                  {data.ppn > 0 && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-ink-muted">DPP 11/12</span>
                        <span className="font-mono text-ink">
                          {formatPdfCurrency(data.dpp)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-muted">PPN 12%</span>
                        <span className="font-mono text-ink">
                          {formatPdfCurrency(data.ppn)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between pt-1 border-t border-slate-800 font-bold text-sm">
                    <span>Jumlah Rp.</span>
                    <span className="font-mono font-black text-ink">
                      {formatPdfCurrency(data.total)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-8 flex justify-between items-end text-xs">
                <div className="text-center flex flex-col justify-between min-h-[115px]">
                  <div>Diterima,</div>
                  <div className="font-bold text-ink-muted">
                    ( ..................................... )
                  </div>
                </div>

                <div className="text-center flex flex-col justify-between min-h-[115px] min-w-[160px]">
                  <div>Hormat kami,</div>
                  <SignatureStampOverlay
                    stampUrl={data.stampUrl}
                    signatureUrl={data.signatureUrl}
                    show={data.showStampAndSignature !== false}
                    size="lg"
                  />
                  <div className="font-bold text-ink">
                    ( {data.directorName} )
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 space-y-4">
              <div className="text-center pt-1">
                <h2 className="text-base font-black tracking-widest uppercase text-ink">
                  K W I T A N S I
                </h2>
              </div>

              <div className="flex justify-between items-center text-xs font-bold pt-1">
                <div>
                  No :{" "}
                  <span className="font-mono">{data.invoiceNumber || "-"}</span>
                </div>
                <div className="text-slate-700 font-mono">
                  No. Vendor : {data.vendorNumber}
                </div>
              </div>

              <div className="space-y-3 pt-1 text-xs">
                <div className="grid grid-cols-[130px_10px_1fr] items-start">
                  <span className="text-ink-muted">Sudah terima dari</span>
                  <span className="font-bold">:</span>
                  <span className="font-bold text-ink uppercase">
                    {data.clientName}
                  </span>
                </div>

                <div className="grid grid-cols-[130px_10px_1fr] items-start">
                  <span className="text-ink-muted">Uang sejumlah</span>
                  <span className="font-bold">:</span>
                  <span className="font-bold text-ink leading-normal">
                    {data.terbilang}
                  </span>
                </div>

                <div className="grid grid-cols-[130px_10px_1fr] items-start">
                  <span className="text-ink-muted">Untuk pembayaran</span>
                  <span className="font-bold">:</span>
                  <div className="space-y-1">
                    <div className="text-ink">
                      1. Sesuai PO.{" "}
                      <span className="font-mono">{data.poNumber}</span>
                    </div>
                    {data.paymentNote && (
                      <div className="text-slate-700 text-[11px]">
                        {data.paymentNote}
                      </div>
                    )}
                    <div className="text-[11px] text-ink-muted italic pt-0.5">
                      Pembayaran ditransfer ke {data.bankName} No. Rek:{" "}
                      {data.bankAccountNumber} a.n {data.bankAccountHolder}
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-8 flex justify-between items-start text-xs">
                <div className="grid grid-cols-[130px_10px_1fr] items-center">
                  <span className="font-bold text-ink">Jumlah</span>
                  <span className="font-bold">:</span>
                  <span className="font-mono font-black text-sm text-ink pl-1">
                    Rp {formatPdfCurrency(data.total)}
                  </span>
                </div>

                <div className="text-right flex flex-col justify-between min-h-[115px] min-w-[160px]">
                  <div className="text-slate-700 text-xs">
                    {data.dateFormatted}
                  </div>
                  <SignatureStampOverlay
                    stampUrl={data.stampUrl}
                    signatureUrl={data.signatureUrl}
                    show={data.showStampAndSignature !== false}
                    align="right"
                    size="lg"
                  />
                  <div className="font-bold text-xs text-ink">
                    ( {data.directorName} )
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="-mx-6 sm:-mx-8 -mb-6 sm:-mb-8 pt-4">
            {footerUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={footerUrl}
                alt="Footer Surat"
                className="w-full h-auto max-h-10 object-contain block"
              />
            ) : (
              <div className="h-6 bg-gradient-to-r from-blue-700 to-amber-500" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
