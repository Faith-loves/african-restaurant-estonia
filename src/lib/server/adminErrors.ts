import { NextResponse } from "next/server";
import { firebaseErrorCode, FIRESTORE_QUOTA_MESSAGE, FIRESTORE_QUOTA_RETRY_SECONDS, isFirestoreQuotaError } from "@/lib/firebase/errors";

export function databaseFailureResponse(error: unknown, fallback = "The restaurant database is temporarily unavailable. Please retry.") {
  if (isFirestoreQuotaError(error)) {
    return NextResponse.json({ error: FIRESTORE_QUOTA_MESSAGE, code: "FIRESTORE_QUOTA" }, { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(FIRESTORE_QUOTA_RETRY_SECONDS) } });
  }
  // Never expose service credentials, Firebase internals or raw exception details.
  console.error("[restaurant database]", firebaseErrorCode(error) || "unknown");
  return NextResponse.json({ error: fallback, code: "DATABASE_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
}

export function adminFailureResponse(error: unknown, forbidden = "Administrator permission required.") {
  const message = error instanceof Error ? error.message : "";
  if (message === "UNAUTHORIZED") return NextResponse.json({ error: "Your sign-in session has expired. Please sign in again.", code: "UNAUTHORIZED" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  if (message === "FORBIDDEN") return NextResponse.json({ error: forbidden, code: "FORBIDDEN" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  return databaseFailureResponse(error, "Unable to verify administrator access because the database is temporarily unavailable.");
}
