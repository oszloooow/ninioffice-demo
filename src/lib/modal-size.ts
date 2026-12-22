export type ModalSize = "sm" | "md" | "lg" | "xl" | "2xl" | "full";

export const MODAL_SIZE_CLASSES: Record<ModalSize, string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-xl",
  lg: "sm:max-w-3xl",
  xl: "sm:max-w-5xl",
  "2xl": "sm:max-w-6xl",
  full: "sm:max-w-[95vw]",
};

/**
 * Resolves the responsive Tailwind max-width class for a ModalShell size token.
 */
export function getModalSizeClass(size?: ModalSize): string {
  if (size && MODAL_SIZE_CLASSES[size]) {
    return MODAL_SIZE_CLASSES[size];
  }
  return MODAL_SIZE_CLASSES.md;
}

const openModalStack: string[] = [];

/**
 * Registers an open modal on the shared LIFO stack and returns an unregister cleanup function.
 * Used to coordinate stacked Escape key dismissal so only the top-most modal closes.
 */
export function registerOpenModal(id: string): () => void {
  const existingIdx = openModalStack.indexOf(id);
  if (existingIdx !== -1) {
    openModalStack.splice(existingIdx, 1);
  }
  openModalStack.push(id);

  return () => {
    const idx = openModalStack.lastIndexOf(id);
    if (idx !== -1) {
      openModalStack.splice(idx, 1);
    }
  };
}

/**
 * Returns true if the given modal id is currently the top-most open modal.
 */
export function isTopMostModal(id: string): boolean {
  return (
    openModalStack.length > 0 && openModalStack[openModalStack.length - 1] === id
  );
}

/**
 * Returns a snapshot of the currently stacked open modal IDs (bottom to top).
 */
export function getOpenModalStack(): readonly string[] {
  return [...openModalStack];
}

/**
 * Clears the shared modal stack (intended for test isolation).
 */
export function resetOpenModalStack(): void {
  openModalStack.length = 0;
}
