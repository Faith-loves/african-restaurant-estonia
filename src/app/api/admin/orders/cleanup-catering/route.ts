import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { bumpNotificationRevision } from "@/lib/admin/notificationRevision";
import { requireOwner } from "@/lib/server/requireAdmin";

// Fixed digests of the two reviewed document ID/reference pairs.
const approved = new Set([
  "79695811090dca39b3d5a98e9e4a8ae7f060b7a3ed684a3b4743c9ac4735baa6",
  "89225a981e7ab3572808934f0c192bff381cc6f4dc1b6bf76f32db0f3d5040ff",
]);

export async function POST(request: Request) {
  try {
    await requireOwner(request);
  } catch (error) {
    return NextResponse.json({ error: "Owner access required." }, { status: error instanceof Error && error.message === "FORBIDDEN" ? 403 : 401 });
  }
  const body = await request.json().catch(() => null);
  if (body?.confirmation !== "DELETE APPROVED CATERING REQUESTS") {
    return NextResponse.json({ error: "Explicit cleanup confirmation required." }, { status: 400 });
  }

  try {
    const deleted = await adminDb.runTransaction(async transaction => {
      const snapshot = await transaction.get(adminDb.collection("cateringRequests"));
      const selected = snapshot.docs.filter(doc => {
        const data = doc.data();
        return typeof data.reference === "string" &&
          approved.has(createHash("sha256").update(doc.id + ":" + data.reference).digest("hex")) &&
          data.serviceType !== "gift-box";
      });
      for (const doc of selected) {
        transaction.delete(doc.ref);
        transaction.delete(adminDb.collection("adminNotifications").doc("catering_" + doc.id));
      }
      if (selected.length) bumpNotificationRevision(transaction, "catering");
      return selected.length;
    });
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.error("Approved catering cleanup failed:", error);
    return NextResponse.json({ error: "Cleanup could not be completed safely. Please retry or review the requests." }, { status: 409 });
  }
}
