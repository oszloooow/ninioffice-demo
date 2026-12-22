"use client";

import React, { useMemo } from "react";
import {
  ShippingLabelCard,
  ShippingLabelSettings,
  buildContentBlocks,
  buildRecipientLines,
  computeLabelLayout,
  expandLabelsByCopies,
  formatSenderHeader,
} from "@/lib/pdf/shipping-label-pdf";

interface ShippingLabelPreviewProps {
  labels: ShippingLabelCard[];
  settings: ShippingLabelSettings;
}

export default function ShippingLabelPreview({
  labels,
  settings,
}: ShippingLabelPreviewProps) {
  const expanded = useMemo(() => expandLabelsByCopies(labels), [labels]);
  const layout = useMemo(
    () => computeLabelLayout(settings, expanded.length),
    [settings, expanded.length]
  );

  // Skala tampilan preview (mm -> px) agar proporsional nyaman di panel split
  const maxDisplayWidthPx = 560;
  const pxPerMm = Math.min(3.2, maxDisplayWidthPx / layout.pageWidthMm);
  const pageW = layout.pageWidthMm * pxPerMm;
  const pageH = layout.pageHeightMm * pxPerMm;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted dark:text-slate-300 bg-slate-100 dark:bg-slate-800/70 px-3 py-2 rounded-xl border border-line dark:border-slate-700">
        <div className="font-semibold">
          Total: <span className="text-ink dark:text-white">{expanded.length}</span> label{" "}
          &middot;{" "}
          <span className="text-ink dark:text-white">{layout.totalPages}</span> halaman{" "}
          <span className="text-ink-subtle">
            ({layout.pageWidthMm.toFixed(0)} &times; {layout.pageHeightMm.toFixed(0)} mm)
          </span>
        </div>
        <div className="font-mono text-[11px] text-ink-muted dark:text-ink-subtle">
          Ukuran label: {layout.labelWidthMm.toFixed(1)} &times; {layout.labelHeightMm.toFixed(1)} mm{" "}
          ({layout.cols}&times;{layout.rows}/hal)
        </div>
      </div>

      <div className="flex flex-col items-center gap-6 overflow-x-auto pb-2">
        {layout.pages.map((pageSlots, pageIdx) => (
          <div key={pageIdx} className="flex flex-col items-center gap-1.5">
            <div className="text-[11px] font-semibold text-ink-muted dark:text-ink-subtle">
              Halaman {pageIdx + 1} dari {layout.totalPages}
            </div>
            <div
              className="relative bg-white shadow-md border border-slate-300 overflow-hidden shrink-0"
              style={{
                width: `${pageW}px`,
                height: `${pageH}px`,
              }}
            >
              {pageSlots.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-ink-subtle italic p-4 text-center">
                  Tambahkan minimal 1 label paket di panel kiri untuk melihat pratinjau.
                </div>
              ) : (
                pageSlots.map((slot) => {
                  const card = expanded[slot.cardIndex];
                  if (!card) return null;

                  const left = slot.xMm * pxPerMm;
                  const top = slot.yMm * pxPerMm;
                  const width = slot.widthMm * pxPerMm;
                  const height = slot.heightMm * pxPerMm;

                  const sizeFactor = Math.max(
                    0.52,
                    Math.min(1.25, Math.min(slot.widthMm / 180, slot.heightMm / 82))
                  );
                  const baseFontPx = Math.max(
                    7,
                    Math.min(14, 10.5 * sizeFactor * settings.fontScale * (pxPerMm / 2.6))
                  );

                  const senderText = formatSenderHeader(card, settings);
                  const recipientLines = buildRecipientLines(card);
                  const contentBlocks = buildContentBlocks(card, settings.showQty);

                  const padX = Math.max(4, Math.min(12, width * 0.028));
                  const padY = Math.max(3, Math.min(8, height * 0.04));

                  return (
                    <React.Fragment key={`${pageIdx}-${slot.cardIndex}`}>
                      {settings.showCutLines && settings.gapMm >= 2 && (
                        <div
                          className="absolute pointer-events-none border border-dashed border-slate-300"
                          style={{
                            left: `${(slot.xMm - settings.gapMm / 2) * pxPerMm}px`,
                            top: `${(slot.yMm - settings.gapMm / 2) * pxPerMm}px`,
                            width: `${(slot.widthMm + settings.gapMm) * pxPerMm}px`,
                            height: `${(slot.heightMm + settings.gapMm) * pxPerMm}px`,
                          }}
                        />
                      )}

                      <div
                        className="absolute border border-slate-900 bg-white text-ink flex flex-col overflow-hidden"
                        style={{
                          left: `${left}px`,
                          top: `${top}px`,
                          width: `${width}px`,
                          height: `${height}px`,
                          fontFamily: "'Times New Roman', Times, serif",
                          fontSize: `${baseFontPx}px`,
                          lineHeight: 1.25,
                        }}
                      >
                        {/* Pengirim */}
                        <div
                          className="border-b border-slate-900 shrink-0 overflow-hidden"
                          style={{ padding: `${padY}px ${padX}px` }}
                        >
                          <div>Pengirim :</div>
                          <div className="break-words">{senderText}</div>
                        </div>

                        {/* Penerima */}
                        <div
                          className="border-b border-slate-900 shrink-0 overflow-hidden"
                          style={{
                            padding: `${padY}px ${padX}px`,
                            maxHeight: `${height * 0.52}px`,
                          }}
                        >
                          <div>Penerima :</div>
                          {recipientLines.map((ln, i) => (
                            <div key={i} className="break-words">
                              {ln}
                            </div>
                          ))}
                          {card.recipientUp?.trim() && (
                            <div style={{ marginTop: `${Math.max(2, baseFontPx * 0.45)}px` }}>
                              U/p : {card.recipientUp.trim()}
                            </div>
                          )}
                        </div>

                        {/* Isi Paket: PO / Item / Custom */}
                        <div
                          className="flex-1 flex flex-col items-center justify-center text-center overflow-hidden"
                          style={{ padding: `${padY}px ${padX}px` }}
                        >
                          {contentBlocks.length === 0 ? (
                            <span className="text-slate-300">-</span>
                          ) : (
                            contentBlocks.map((block, bIdx) => (
                              <div
                                key={bIdx}
                                style={{
                                  marginTop: bIdx > 0 ? `${Math.max(2, baseFontPx * 0.55)}px` : 0,
                                }}
                                className="w-full"
                              >
                                {block.header && (
                                  <div className="font-bold break-words">{block.header}</div>
                                )}
                                {block.lines.map((ln, lIdx) => (
                                  <div key={lIdx} className="break-words">
                                    {ln}
                                  </div>
                                ))}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
