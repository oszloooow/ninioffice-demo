"use client";

import React from "react";
import SignatureStampOverlay from "@/components/documents/SignatureStampOverlay";
import { formatDocumentIDR } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import type { QuotationDocumentData } from "@/lib/pdf/quotation-pdf";

export interface QuotationPreviewProps {
  data: QuotationDocumentData;
}

export default function QuotationPreview({ data }: QuotationPreviewProps) {
  const rawHeader = data.headerUrl || "/templates/demo-kop-header.svg";
  const rawFooter = data.footerUrl || "/templates/demo-kop-footer.svg";
  const headerUrl = isSafeAssetUrl(rawHeader, { allowPdfDataUri: false })
    ? rawHeader
    : "";
  const footerUrl = isSafeAssetUrl(rawFooter, { allowPdfDataUri: false })
    ? rawFooter
    : "";

  return (
    <div className="bg-slate-200 p-2.5 sm:p-4 rounded-2xl overflow-x-auto">
      <div className="w-full min-w-[520px] max-w-[700px] mx-auto bg-white text-ink shadow-md rounded-sm border border-slate-300 flex flex-col justify-between min-h-[850px] p-5 sm:p-8 text-xs relative font-sans leading-relaxed overflow-hidden">
        <div className="-mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-5">
          {headerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={headerUrl}
              alt="Kop Surat"
              className="w-full h-auto max-h-24 object-contain block"
            />
          ) : (
            <div className="h-16 bg-ink flex items-center justify-between px-6 text-white">
              <div>
                <div className="font-black text-sm tracking-tight">
                  {data.companyName}
                </div>
                <div className="text-[10px] text-slate-300">
                  Dokumen Penawaran Resmi
                </div>
              </div>
              <div className="text-right text-[10px] uppercase font-bold tracking-wider text-slate-300">
                Quotation
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 space-y-4">
          <div className="flex justify-between items-center text-xs font-bold pt-1">
            <div className="text-ink">
              No :{" "}
              <span className="font-mono">{data.quotationNumber || "-"}</span>
            </div>
            <div className="text-slate-700 font-medium">
              {data.dateFormatted}
            </div>
          </div>

          <div className="space-y-0.5 text-xs text-ink">
            <div>Kepada Yth,</div>
            <div className="font-bold text-ink text-sm">
              {data.clientName || "PT. SOLUSI BANGUN INDONESIA"}
            </div>
            {data.clientPic && (
              <div className="text-slate-700">{data.clientPic}</div>
            )}
            <div className="text-slate-700">
              {data.clientAddressCity || "Di Tempat"}
            </div>
          </div>

          <div className="space-y-1 pt-1">
            <div className="font-bold text-ink">
              {data.openingGreeting || "Dengan Hormat,"}
            </div>
            <div className="text-slate-700 leading-normal">
              {data.openingText ||
                "Berikut penawaran harga untuk part/kebutuhan yang diminta sebagai berikut :"}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-400 rounded-xs">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400 font-bold text-ink text-[10px] uppercase tracking-wider">
                  <th className="py-1.5 px-2 text-center border-r border-slate-300 w-8">
                    No
                  </th>
                  <th className="py-1.5 px-2 text-left border-r border-slate-300">
                    NAMA PART / BARANG
                  </th>
                  <th className="py-1.5 px-2 text-left border-r border-slate-300">
                    MERK &amp; TIPE
                  </th>
                  <th className="py-1.5 px-2 text-center border-r border-slate-300 w-16">
                    QTY
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-300 w-24">
                    HARGA
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-slate-300 w-24">
                    TOTAL
                  </th>
                  <th className="py-1.5 px-2 text-left w-24">KETERANGAN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {data.items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-4 text-center text-ink-subtle italic"
                    >
                      Belum ada baris part / barang penawaran
                    </td>
                  </tr>
                ) : (
                  data.items.map((it, idx) => (
                    <tr key={idx} className="hover:bg-canvas">
                      <td className="py-1.5 px-2 text-center border-r border-line text-ink-muted">
                        {it.no || idx + 1}
                      </td>
                      <td className="py-1.5 px-2 text-left border-r border-line font-medium text-ink">
                        {it.partName || "-"}
                      </td>
                      <td className="py-1.5 px-2 text-left border-r border-line text-slate-700">
                        {it.typeBrand || "-"}
                      </td>
                      <td className="py-1.5 px-2 text-center border-r border-line text-ink whitespace-nowrap">
                        {it.qty} {it.unit || "ea"}
                      </td>
                      <td className="py-1.5 px-2 text-right border-r border-line font-mono text-ink">
                        {formatDocumentIDR(it.price)}
                      </td>
                      <td className="py-1.5 px-2 text-right border-r border-line font-mono font-semibold text-ink">
                        {formatDocumentIDR(it.total)}
                      </td>
                      <td className="py-1.5 px-2 text-left text-ink-muted text-[10px]">
                        {it.notes || "-"}
                      </td>
                    </tr>
                  ))
                )}

                <tr className="bg-canvas font-bold border-t border-slate-400">
                  <td
                    colSpan={5}
                    className="py-1.5 px-3 text-right border-r border-slate-300"
                  >
                    {data.ppnMode !== "NONE" ? "Jumlah Subtotal" : "Jumlah"}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-ink border-r border-slate-300">
                    {formatDocumentIDR(data.subtotal)}
                  </td>
                  <td className="bg-slate-100"></td>
                </tr>

                {data.ppnMode !== "NONE" && data.ppn > 0 && (
                  <tr className="bg-canvas text-[10.5px]">
                    <td
                      colSpan={5}
                      className="py-1 px-3 text-right text-slate-700 border-r border-slate-300"
                    >
                      {data.ppnMode === "INCLUDE_12"
                        ? "PPN 12% (Termasuk)"
                        : "PPN 12% (Ditambahkan)"}
                    </td>
                    <td className="py-1 px-2 text-right font-mono text-ink border-r border-slate-300">
                      {formatDocumentIDR(data.ppn)}
                    </td>
                    <td className="bg-slate-100"></td>
                  </tr>
                )}

                {data.ppnMode === "ADD_12" && (
                  <tr className="bg-slate-100 font-extrabold border-t border-slate-300">
                    <td
                      colSpan={5}
                      className="py-1.5 px-3 text-right text-ink border-r border-slate-300"
                    >
                      Total Penawaran
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-ink border-r border-slate-300">
                      {formatDocumentIDR(data.total)}
                    </td>
                    <td className="bg-slate-200"></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="pt-2 text-slate-700">
            {data.closingText ||
              "Demikian penawaran dari kami, atas kerjasamanya kami ucapkan terimakasih."}
          </div>

          <div className="pt-4 flex flex-col justify-between min-h-[120px] max-w-[230px]">
            <div className="font-bold text-ink">{data.companyName}</div>
            <SignatureStampOverlay
              stampUrl={data.stampUrl}
              signatureUrl={data.signatureUrl}
              show={data.showStampAndSignature !== false}
              align="left"
              size="lg"
            />
            <div>
              <div className="font-bold text-ink underline underline-offset-4">
                ( {data.directorName} )
              </div>
              <div className="text-ink-muted font-medium">
                {data.directorTitle || "Direktur"}
              </div>
            </div>
          </div>
        </div>

        <div className="-mx-6 sm:-mx-8 -mb-6 sm:-mb-8 mt-6">
          {footerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={footerUrl}
              alt="Footer Surat"
              className="w-full h-auto max-h-16 object-contain block"
            />
          ) : (
            <div className="border-t border-line pt-2 px-6 pb-2 text-[10px] text-ink-muted italic flex justify-between">
              <span>{data.companyName}</span>
              <span>Dokumen Penawaran Resmi</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
