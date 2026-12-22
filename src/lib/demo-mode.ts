/** Mode demo: tidak ada email, penyimpanan awan, backup, atau OAuth nyata. */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}

/** Batas unggahan pada demo supaya disk server tidak membengkak. */
export const DEMO_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
