"use client";

import { Button } from "@/ui/niniworks/button";
import React, { useEffect, useState } from "react";
import { FileCheck2, Truck } from "lucide-react";
import SignatureStampOverlay from "@/components/documents/SignatureStampOverlay";
import { isSafeAssetUrl } from "@/lib/asset-url";
import {
  SBI_LOGO_BASE64,
  type BastSjDocumentData,
} from "@/lib/pdf/bast-sj-pdf";
import { formatPdfCurrency } from "@/lib/pdf/faktur-pdf";

export interface BastSjPreviewProps {
  data: BastSjDocumentData;
  defaultPage?: "BAST" | "SJ";
}

export default function BastSjPreview({
  data,
  defaultPage = "BAST",
}: BastSjPreviewProps) {
  const [activePage, setActivePage] = useState<"BAST" | "SJ">(defaultPage);

  useEffect(() => {
    setActivePage(defaultPage);
  }, [defaultPage]);

  const rawHeader = data.headerUrl || "/templates/demo-kop-header.svg";
  const rawFooter = data.footerUrl || "/templates/demo-kop-footer.svg";
  const headerUrl = isSafeAssetUrl(rawHeader, { allowPdfDataUri: false })
    ? rawHeader
    : "";
  const footerUrl = isSafeAssetUrl(rawFooter, { allowPdfDataUri: false })
    ? rawFooter
    : "";

  const isSbi = data.useSbiTemplate !== false;
  const minRowsCount = Math.max(11, Math.ceil(data.items.length / 11) * 11);
  const bastRows = Array.from(
    { length: minRowsCount },
    (_, idx) => data.items[idx] || null
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between bg-soft p-1 rounded-xl gap-1">
        <Button variant="unstyled"
          type="button"
          onClick={() => setActivePage("BAST")}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activePage === "BAST"
              ? "bg-surface text-accent-strong shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          <span>
            {isSbi
              ? "Halaman 1: BAST (Format Baku SBI)"
              : "Halaman 1: BAST / Berita Acara Serah Terima"}
          </span>
        </Button>

        <Button variant="unstyled"
          type="button"
          onClick={() => setActivePage("SJ")}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
            activePage === "SJ"
              ? "bg-surface text-accent-strong shadow-xs"
              : "text-ink-muted hover:text-ink"
          }`}
        >
          <Truck className="w-3.5 h-3.5" />
          <span>Halaman 2: Surat Jalan (Kop PT Aktif)</span>
        </Button>
      </div>

      <div className="bg-soft p-2.5 sm:p-4 rounded-2xl overflow-x-auto">
        {activePage === "BAST" ? (
          <div className="w-full min-w-[460px] max-w-[680px] mx-auto bg-surface text-ink shadow-md border border-line-strong p-3 sm:p-4 text-[9.5px] font-sans leading-tight">
            <div className="border-[1.5px] border-line-strong font-normal">
              <div className="grid grid-cols-[30.45%_42.54%_27.01%] border-b-[1.5px] border-line-strong">
                <div className="row-span-2 border-r-[1.5px] border-line-strong flex flex-col">
                  <div className="p-1.5 border-b-[1.5px] border-line-strong space-y-0.5 text-[7px] sm:text-[7.5px] leading-[1.2]">
                    {isSbi ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={SBI_LOGO_BASE64}
                          alt="Logo SBI"
                          className="h-6 w-auto object-contain mb-1"
                        />
                        <div>PT Solusi Bangun Indonesia Tbk.</div>
                        <div>Talavera Suite Lt. 15,</div>
                        <div>Talavera Office Park, Jl. Letjen, TB Simatupang</div>
                        <div>
                          Kav 22-26 RT 001, Cilandak Barat, Jakarta Selatan
                        </div>
                        <div>DKI Jakarta 12430</div>
                        <div>Tel. (62-21) 2986 1000, Fax, (62-21) 2986 3333</div>
                        <div>www.solusibangunindonesia.co.id</div>
                      </>
                    ) : (
                      <>
                        <div className="font-bold uppercase">
                          PENERIMA / KLIEN
                        </div>
                        <div className="font-semibold">
                          {data.clientName || "-"}
                        </div>
                        <div>{data.clientDestination || "Di Tempat"}</div>
                      </>
                    )}
                  </div>
                  <div className="p-1.5 text-[7.5px] sm:text-[8px] leading-[1.3] space-y-0.5 flex-1">
                    <div>
                      NOMOR VENDOR : <span>{data.vendorNumber || "-"}</span>
                    </div>
                    <div>
                      NAMA VENDOR : <span>{data.vendorName || "-"}</span>
                    </div>
                    <div>ALAMAT :</div>
                    <div className="text-[7px] sm:text-[7.5px] break-words">
                      {data.vendorAddress || "-"}
                      {data.vendorPhone ? ` Telp: ${data.vendorPhone}` : ""}
                    </div>
                  </div>
                </div>

                <div className="border-r-[1.5px] border-b-[1.5px] border-line-strong py-2 px-1 text-center flex flex-col justify-center">
                  <div className="text-[10px] sm:text-[11px] font-bold tracking-tight leading-tight whitespace-nowrap">
                    BERITA ACARA SERAH TERIMA
                  </div>
                  <div className="text-[10px] sm:text-[11px] font-bold tracking-tight leading-tight">
                    BARANG
                  </div>
                </div>

                <div className="border-b-[1.5px] border-line-strong px-2 py-2 flex items-center text-[7.5px]">
                  Halaman : 1
                  {minRowsCount > 11
                    ? ` / ${Math.ceil(minRowsCount / 11)}`
                    : ""}
                </div>

                <div className="border-r-[1.5px] border-line-strong p-1.5 space-y-0.5 text-[7px] sm:text-[7.5px] leading-[1.4]">
                  <div className="grid grid-cols-[58px_1fr]">
                    <span>NO &nbsp;&nbsp;BAST</span>
                    <span className="truncate">: {data.bastNumber || "-"}</span>
                  </div>
                  <div className="grid grid-cols-[58px_1fr]">
                    <span>TGL &nbsp;BAST</span>
                    <span className="truncate">
                      : {data.bastDateFormatted || "-"}
                    </span>
                  </div>
                  <div className="grid grid-cols-[58px_1fr]">
                    <span>DOC DATE</span>
                    <span className="truncate">
                      : {data.docDate || "...................................."}
                    </span>
                  </div>
                  <div className="grid grid-cols-[58px_1fr]">
                    <span>Delivery Note</span>
                    <span className="truncate">
                      :{" "}
                      {data.deliveryNote ||
                        "...................................."}
                    </span>
                  </div>
                  <div className="grid grid-cols-[58px_1fr]">
                    <span>Bill Of Lading</span>
                    <span className="truncate">
                      :{" "}
                      {data.billOfLading ||
                        "...................................."}
                    </span>
                  </div>
                </div>

                <div className="p-1.5 space-y-0.5 text-[6px] sm:text-[6.5px] leading-[1.45]">
                  <div className="grid grid-cols-[64px_1fr] gap-x-0.5">
                    <span className="whitespace-nowrap">NOMOR PO</span>
                    <span className="break-all">: {data.poNumber || "-"}</span>
                  </div>
                  <div className="grid grid-cols-[64px_1fr] gap-x-0.5">
                    <span className="whitespace-nowrap">TGL PO</span>
                    <span>: {data.poDateFormatted || ""}</span>
                  </div>
                  <div className="grid grid-cols-[64px_1fr] gap-x-0.5">
                    <span className="whitespace-nowrap">DELIVERY DATE PO</span>
                    <span>: {data.poDeliveryDateFormatted || ""}</span>
                  </div>
                  <div className="grid grid-cols-[64px_1fr] gap-x-0.5">
                    <span className="whitespace-nowrap">NILAI PO</span>
                    <span className="whitespace-nowrap">
                      : Rp.{formatPdfCurrency(data.poTotalValue)}
                    </span>
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse table-fixed text-[8px]">
                <colgroup>
                  <col className="w-[4.15%]" />
                  <col className="w-[15.02%]" />
                  <col className="w-[5.18%]" />
                  <col className="w-[6.10%]" />
                  <col className="w-[42.54%]" />
                  <col className="w-[12.56%]" />
                  <col className="w-[14.45%]" />
                </colgroup>
                <thead>
                  <tr className="border-b-[1.5px] border-line-strong font-bold text-center text-[7px] sm:text-[7.5px]">
                    <th className="border-r-[1.5px] border-line-strong py-1.5">No</th>
                    <th className="border-r-[1.5px] border-line-strong py-1.5">
                      {isSbi ? "Material Master" : "Kode Barang"}
                    </th>
                    <th className="border-r-[1.5px] border-line-strong py-1.5">
                      Uom
                    </th>
                    <th className="border-r-[1.5px] border-line-strong py-1 px-0.5 leading-tight text-[6.5px] sm:text-[7px]">
                      Jumlah
                      <br />
                      Barang
                    </th>
                    <th className="border-r-[1.5px] border-line-strong py-1.5">
                      Nama Barang
                    </th>
                    <th className="border-r-[1.5px] border-line-strong py-1 px-0.5 leading-tight text-[6.5px] sm:text-[7px]">
                      Harga Satuan (IDR)
                    </th>
                    <th className="py-1 px-0.5 leading-tight text-[6.5px] sm:text-[7px]">
                      Jumlah Harga (IDR)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bastRows.map((item, idx) => (
                    <tr
                      key={idx}
                      className="border-b-[1.5px] border-line-strong last:border-b-0 h-8"
                    >
                      <td className="border-r-[1.5px] border-line-strong text-center align-middle">
                        {idx + 1}
                      </td>
                      <td className="border-r-[1.5px] border-line-strong text-center align-middle px-1 text-[7.5px] sm:text-[8px] truncate">
                        {item?.mmNumber || ""}
                      </td>
                      <td className="border-r-[1.5px] border-line-strong text-center align-middle">
                        {item ? item.qty : ""}
                      </td>
                      <td className="border-r-[1.5px] border-line-strong text-center align-middle">
                        {item ? item.unit || "EA" : ""}
                      </td>
                      <td className="border-r-[1.5px] border-line-strong align-middle px-1.5 py-0.5 text-[7.5px] sm:text-[8px] leading-tight break-words">
                        {item?.name || ""}
                      </td>
                      <td className="border-r-[1.5px] border-line-strong align-middle px-1 text-[7.5px] sm:text-[8px]">
                        {item ? (
                          <div className="flex justify-between gap-0.5">
                            <span>Rp</span>
                            <span>{formatPdfCurrency(item.price)}</span>
                          </div>
                        ) : null}
                      </td>
                      <td className="align-middle px-1 text-[7.5px] sm:text-[8px]">
                        {item ? (
                          <div className="flex justify-between gap-0.5">
                            <span>Rp</span>
                            <span>{formatPdfCurrency(item.total)}</span>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-[72.99%_12.56%_14.45%] font-normal">
              <div />
              <div className="border-l-[1.5px] border-b-[1.5px] border-r-[1.5px] border-line-strong py-1 text-center text-[8px]">
                TOTAL
              </div>
              <div className="border-b-[1.5px] border-r-[1.5px] border-line-strong py-1 px-1 flex justify-between items-center text-[7.5px] sm:text-[8px]">
                <span>Rp</span>
                <span>{formatPdfCurrency(data.total)}</span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-[10.5%_19.95%_42.54%_12.56%_14.45%] items-center text-[7.5px] sm:text-[8px] font-normal">
              <div />
              <div>Dengan huruf</div>
              <div className="pl-[5%] pr-2 leading-[1.45]">
                <span className="underline decoration-black underline-offset-[3px] uppercase">
                  {data.terbilang}
                </span>
              </div>
              <div className="text-right pr-2.5 leading-none">IDR</div>
              <div className="border-[1.5px] border-line-strong py-0.5 px-1 flex items-center justify-between leading-none">
                <span>Rp</span>
                <span>{formatPdfCurrency(data.total)}</span>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-[72.99%_27.01%] text-center text-[7.5px] sm:text-[8px] font-normal">
              <div className="flex flex-col justify-between min-h-[104px]">
                <div>
                  <div className="uppercase">
                    {isSbi
                      ? "PT. SOLUSI BANGUN INDONESIA"
                      : data.clientName || "PENERIMA"}
                  </div>
                  <div>Yang Menerima</div>
                </div>
                <div>.........................................</div>
              </div>
              <div className="flex flex-col justify-between min-h-[104px]">
                <div>
                  <div>{data.vendorName || "PT DEMO NINIWORKS"}</div>
                  <div>Yang Menyerahkan</div>
                </div>
                <SignatureStampOverlay
                  stampUrl={data.stampUrl}
                  signatureUrl={data.bastSignatureUrl}
                  show={data.showStampAndSignature !== false}
                  size="md"
                />
                <div>
                  <div>{data.bastSignerName || "-"}</div>
                  <div>....................................</div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="w-full min-w-[460px] max-w-[650px] mx-auto bg-surface text-ink shadow-md border border-line-strong flex flex-col justify-between min-h-[760px] p-5 sm:p-7 text-xs relative font-sans overflow-hidden">
            <div className="-mx-5 sm:-mx-7 -mt-5 sm:-mt-7 mb-5">
              {headerUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={headerUrl}
                  alt="Kop Surat PT"
                  className="w-full h-auto max-h-20 object-contain block"
                />
              ) : (
                <div className="h-14 bg-ink flex items-center px-6 text-white font-bold text-sm">
                  {data.vendorName}
                </div>
              )}
            </div>

            <div className="flex-1 flex flex-col">
              <div className="text-center mb-5">
                <h2 className="text-sm font-bold tracking-wider uppercase">
                  SURAT JALAN
                </h2>
              </div>

              <div className="flex justify-between items-start gap-3 text-[10.5px] leading-relaxed mb-5">
                <div className="space-y-1">
                  <div className="grid grid-cols-[56px_1fr]">
                    <span>{data.city || "Cilacap"},</span>
                    <span>{data.sjDateFormatted || "-"}</span>
                  </div>
                  <div className="grid grid-cols-[56px_1fr]">
                    <span>No SJ :</span>
                    <span className="font-mono">{data.sjNumber || "-"}</span>
                  </div>
                  <div className="grid grid-cols-[56px_1fr]">
                    <span>No PO :</span>
                    <span className="font-mono">{data.poNumber || "-"}</span>
                  </div>
                </div>

                <div className="space-y-1 min-w-[155px] max-w-[215px]">
                  <div>Kepada Yth,</div>
                  <div className="font-medium">{data.clientName || "-"}</div>
                  <div>{data.clientDestination || "Di Tempat"}</div>
                </div>
              </div>

              <div className="border-x border-b border-line-strong flex flex-col min-h-[340px]">
                <div className="border-t-[3px] border-double border-line-strong border-b border-b-black grid grid-cols-[36px_96px_1fr_68px] text-[10.5px] text-center py-1">
                  <div className="border-r border-line-strong">NO</div>
                  <div className="border-r border-line-strong">MMID</div>
                  <div className="border-r border-line-strong">Description</div>
                  <div>Qty</div>
                </div>

                <div className="flex-1 flex flex-col text-[10px]">
                  {data.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[36px_96px_1fr_68px]"
                    >
                      <div className="border-r border-line-strong pt-2 pb-1 text-center leading-snug">
                        {it.no || idx + 1}
                      </div>
                      <div className="border-r border-line-strong pt-2 pb-1 px-1.5 font-mono leading-snug truncate">
                        {it.mmNumber || "\u00A0"}
                      </div>
                      <div className="border-r border-line-strong pt-2 pb-1 px-2 leading-snug break-words">
                        {it.name}
                      </div>
                      <div className="pt-2 pb-1 px-1.5 leading-snug flex justify-between font-mono">
                        <span>{it.qty}</span>
                        <span>{it.unit || "EA"}</span>
                      </div>
                    </div>
                  ))}
                  <div className="flex-1 grid grid-cols-[36px_96px_1fr_68px]">
                    <div className="border-r border-line-strong" />
                    <div className="border-r border-line-strong" />
                    <div className="border-r border-line-strong" />
                    <div />
                  </div>
                </div>
              </div>

              <div className="mt-7 flex justify-between items-stretch px-3 text-[10px]">
                <div className="text-center flex flex-col justify-between min-h-[96px]">
                  <div>Diterima,</div>
                  <div>.............................</div>
                </div>

                <div className="text-center flex flex-col justify-between min-h-[96px] min-w-[160px]">
                  <div>
                    <div>Hormat Kami,</div>
                    <div>{data.vendorName || "PT DEMO NINIWORKS"}</div>
                  </div>
                  <SignatureStampOverlay
                    stampUrl={data.stampUrl}
                    signatureUrl={data.sjSignatureUrl}
                    show={data.showStampAndSignature !== false}
                    size="sm"
                  />
                  <div className="uppercase">{data.sjSignerName || "-"}</div>
                </div>
              </div>
            </div>

            <div className="-mx-5 sm:-mx-7 -mb-5 sm:-mb-7 mt-5">
              {footerUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={footerUrl}
                  alt="Footer Kop Surat PT"
                  className="w-full h-auto max-h-12 object-contain block"
                />
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
