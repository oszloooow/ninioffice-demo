"use client";

import { useEffect, useRef } from "react";

/**
 * Tombol Back menutup panel yang terbuka, bukan meninggalkan layar.
 * Tiap panel menambah satu entri riwayat; hanya panel paling atas yang menjawab Back.
 */
interface Entry {
  onPop: () => void;
  /** Alamat saat entri dipasang; entri hanya dilepas bila alamat ini masih berlaku. */
  loc: string;
}

const here = () => window.location.pathname + window.location.search;
let released: Entry[] = [];
let flushQueued = false;

/**
 * Panel yang ditutup lewat kode melepas entrinya. Beberapa panel yang ditutup bersamaan
 * dilepas sekaligus (satu go(-n)). Bila alamat sudah berpindah (mis. simpan lalu
 * router.push) atau entri aktif bukan entri panel, riwayat tidak disentuh.
 */
function flushReleased() {
  flushQueued = false;
  const list = released;
  released = [];
  const state = window.history.state as { nwOverlay?: boolean } | null;
  if (!state?.nwOverlay) return;
  const n = list.filter((e) => e.loc === here()).length;
  if (n === 0) return;
  skip += 1;
  window.history.go(-n);
}

const stack: Entry[] = [];
let skip = 0;
let bound = false;

function pushEntry() {
  // Pertahankan state milik router Next.js supaya Back tidak memuat ulang halaman.
  window.history.pushState({ ...(window.history.state ?? {}), nwOverlay: true }, "");
}

const waiting: Array<() => void> = [];

/**
 * Lepas entri panel teratas dan tunggu browser selesai mundur. Pakai ini sebelum
 * pindah halaman sesudah simpan, supaya navigasi baru tidak berlomba dengan mundurnya riwayat.
 */
export function releaseTopBackEntry(): Promise<void> {
  const entry = stack[stack.length - 1];
  const state = window.history.state as { nwOverlay?: boolean } | null;
  if (!entry || !state?.nwOverlay || entry.loc !== here()) return Promise.resolve();
  stack.pop();
  return new Promise((resolve) => {
    // Browser bisa tidak pernah mengirim popstate (mis. navigasi lain sedang berjalan). Jangan
    // menggantung form selamanya: sesudah batas waktu lanjutkan, dan popstate yang terlambat
    // tidak lagi ditelan sebagai mundur buatan sendiri.
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      const i = waiting.indexOf(done);
      if (i < 0) return;
      waiting.splice(i, 1);
      skip = Math.max(0, skip - 1);
      resolve();
    }, RELEASE_TIMEOUT_MS);
    waiting.push(done);
    skip += 1;
    window.history.back();
  });
}

const RELEASE_TIMEOUT_MS = 1000;

function onPopState(e: PopStateEvent) {
  if (skip > 0) {
    skip -= 1;
    waiting.shift()?.();
    // Mundur buatan sendiri: jangan sampai router Next ikut memulihkan state dan
    // membatalkan navigasi yang sedang berjalan (mis. router.push sesudah simpan).
    e.stopImmediatePropagation();
    return;
  }
  stack[stack.length - 1]?.onPop();
}

/**
 * Selama `open`, Back memanggil `onClose`. Kalau `keepOpen()` bernilai true
 * (ada isian belum disimpan, atau sedang berjalan) entri dipasang lagi supaya
 * Back berikutnya tetap bisa ditangkap dan panel tidak ikut tertutup.
 */
export function useBackClose(open: boolean, onClose: () => void, keepOpen?: () => boolean) {
  const latest = useRef({ onClose, keepOpen });
  useEffect(() => {
    latest.current = { onClose, keepOpen };
  });

  useEffect(() => {
    if (!open) return;
    const entry: Entry = {
      loc: here(),
      onPop() {
        if (latest.current.keepOpen?.()) pushEntry();
        else stack.splice(stack.indexOf(entry), 1);
        latest.current.onClose();
      },
    };
    pushEntry();
    stack.push(entry);
    if (!bound) {
      window.addEventListener("popstate", onPopState, true);
      bound = true;
    }
    return () => {
      const i = stack.indexOf(entry);
      if (i < 0) return; // Back sudah mengambil entrinya.
      stack.splice(i, 1);
      released.push(entry);
      if (!flushQueued) {
        flushQueued = true;
        queueMicrotask(flushReleased);
      }
    };
  }, [open]);
}
