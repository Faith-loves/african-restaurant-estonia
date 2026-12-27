export const FIRESTORE_QUOTA_RETRY_SECONDS = 900;
export const FIRESTORE_QUOTA_MESSAGE = "The restaurant database has reached its usage limit. Your saved menu has not been reset. Please try again once Firebase service is restored.";

export function firebaseErrorCode(error: unknown): string {
  if (!error || typeof error !== "object" || !("code" in error)) return "";
  return String(error.code).toLowerCase();
}

export function isFirestoreQuotaError(error: unknown) {
  const code = firebaseErrorCode(error);
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  return code === "8" || code === "429" || /resource[-_]exhausted|quota[-_]exceeded/.test(code) ||
    /\bresource[_ ]exhausted\b|\bquota exceeded\b/i.test(message);
}
