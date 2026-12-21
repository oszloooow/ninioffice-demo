"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "./button";
import { copy, userMessage } from "./copy";
import { Modal } from "./overlay";

/**
 * Konfirmasi untuk hapus atau void, menyebut nama datanya. Selama `onConfirm` berjalan
 * dialog terkunci. Berhasil: `onClose` dipanggil. Gagal (lempar error): tetap terbuka
 * dengan pesannya bila ditulis untuk pengguna (`UserError`, atau Error pendek tanpa istilah teknis);
 * galat teknis diganti `copy.actionFailed`.
 */
export function ConfirmDialog({
  open,
  title,
  itemName,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  itemName: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const itemId = useId();
  // Ditutup dari mana pun: pesan gagal tidak ikut ke pembukaan berikutnya.
  if (!open && error !== null) setError(null);

  // Escape ditahan di keydown: kalau hanya ditolak di "cancel", Escape kedua tetap menutup.
  useEffect(() => {
    if (!busy) return;
    const block = (e: KeyboardEvent) => e.key === "Escape" && e.preventDefault();
    document.addEventListener("keydown", block, true);
    return () => document.removeEventListener("keydown", block, true);
  }, [busy]);

  function close() {
    if (running.current) return;
    onClose();
  }

  async function confirm() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    let ok = false;
    try {
      await onConfirm();
      ok = true;
    } catch (e) {
      setError(userMessage(e, copy.actionFailed));
    }
    running.current = false;
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal
      open={open}
      onClose={close}
      closeDisabled={busy}
      title={title}
      describedBy={itemId}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            {copy.cancel}
          </Button>
          <Button variant="danger" onClick={confirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p id={itemId} className="break-words text-base font-bold text-ink">
        {itemName}
      </p>
      {error && (
        <p role="alert" className="mt-3 break-words font-semibold text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
