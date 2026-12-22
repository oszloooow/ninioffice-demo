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
    <div className="bg-soft p-2.5 sm:p-4 rounded-2xl overflow-x-auto">
      <div className="w-full min-w-[520px] max-w-[700px] mx-auto bg-surface text-ink shadow-md rounded-sm border border-line-strong flex flex-col justify-between min-h-[850px] p-5 sm:p-8 text-xs relative font-sans leading-relaxed overflow-hidden">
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
                <div className="text-[10px] text-ink-subtle">
                  Dokumen Penawaran Resmi
                </div>
              </div>
              <div className="text-right text-[10px] uppercase font-bold tracking-wider text-ink-subtle">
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
            <div className="text-ink-muted font-medium">
              {data.dateFormatted}
            </div>
          </div>

          <div className="space-y-0.5 text-xs text-ink">
            <div>Kepada Yth,</div>
            <div className="font-bold text-ink text-sm">
              {data.clientName || "PT. SOLUSI BANGUN INDONESIA"}
            </div>
            {data.clientPic && (
              <div className="text-ink-muted">{data.clientPic}</div>
            )}
            <div className="text-ink-muted">
              {data.clientAddressCity || "Di Tempat"}
            </div>
          </div>

          <div className="space-y-1 pt-1">
            <div className="font-bold text-ink">
              {data.openingGreeting || "Dengan Hormat,"}
            </div>
            <div className="text-ink-muted leading-normal">
              {data.openingText ||
                "Berikut penawaran harga untuk part/kebutuhan yang diminta sebagai berikut :"}
            </div>
          </div>

          <div className="overflow-x-auto border border-line-strong rounded-xs">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-soft border-b border-line-strong font-bold text-ink text-[10px] uppercase tracking-wider">
                  <th className="py-1.5 px-2 text-center border-r border-line-strong w-8">
                    No
                  </th>
                  <th className="py-1.5 px-2 text-left border-r border-line-strong">
                    NAMA PART / BARANG
                  </th>
                  <th className="py-1.5 px-2 text-left border-r border-line-strong">
                    MERK &amp; TIPE
                  </th>
                  <th className="py-1.5 px-2 text-center border-r border-line-strong w-16">
                    QTY
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-line-strong w-24">
                    HARGA
                  </th>
                  <th className="py-1.5 px-2 text-right border-r border-line-strong w-24">
                    TOTAL
                  </th>
                  <th className="py-1.5 px-2 text-left w-24">KETERANGAN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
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
                      <td className="py-1.5 px-2 text-left border-r border-line text-ink-muted">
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

                <tr className="bg-canvas font-bold border-t border-line-strong">
                  <td
                    colSpan={5}
                    className="py-1.5 px-3 text-right border-r border-line-strong"
                  >
                    {data.ppnMode !== "NONE" ? "Jumlah Subtotal" : "Jumlah"}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono text-ink border-r border-line-strong">
                    {formatDocumentIDR(data.subtotal)}
                  </td>
                  <td className="bg-soft"></td>
                </tr>

                {data.ppnMode !== "NONE" && data.ppn > 0 && (
                  <tr className="bg-canvas text-[10.5px]">
                    <td
                      colSpan={5}
                      className="py-1 px-3 text-right text-ink-muted border-r border-line-strong"
                    >
                      {data.ppnMode === "INCLUDE_12"
                        ? "PPN 12% (Termasuk)"
                        : "PPN 12% (Ditambahkan)"}
                    </td>
                    <td className="py-1 px-2 text-right font-mono text-ink border-r border-line-strong">
                      {formatDocumentIDR(data.ppn)}
                    </td>
                    <td className="bg-soft"></td>
                  </tr>
                )}

                {data.ppnMode === "ADD_12" && (
                  <tr className="bg-soft font-extrabold border-t border-line-strong">
                    <td
                      colSpan={5}
                      className="py-1.5 px-3 text-right text-ink border-r border-line-strong"
                    >
                      Total Penawaran
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-ink border-r border-line-strong">
                      {formatDocumentIDR(data.total)}
                    </td>
                    <td className="bg-soft"></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="pt-2 text-ink-muted">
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
