import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { bumpNotificationRevision } from "@/lib/admin/notificationRevision";
import { requireOwner } from "@/lib/server/requireAdmin";
import { planApprovedTestCleanup } from "@/lib/server/approvedTestOrders";

// This endpoint cannot delete arbitrary orders: the approved historical
// references and the retained Kelvin reference are fixed server-side.
export async function POST(request: Request) {
  try {
    await requireOwner(request);
  } catch (error) {
    return NextResponse.json({ error: "Owner access required." }, { status: error instanceof Error && error.message === "FORBIDDEN" ? 403 : 401 });
  }

  const body = await request.json().catch(() => null);
  if (body?.confirmation !== "DELETE APPROVED TEST ORDERS") {
    return NextResponse.json({ error: "Explicit cleanup confirmation required." }, { status: 400 });
  }

  try {
    const deleted = await adminDb.runTransaction(async transaction => {
      const snapshot = await transaction.get(adminDb.collection("orders"));
      const selected = planApprovedTestCleanup(snapshot.docs.map(doc => ({ id: doc.id, data: doc.data(), ref: doc.ref })));
      for (const order of selected) {
        transaction.delete(order.ref);
        transaction.delete(adminDb.collection("adminNotifications").doc("order_" + order.id));
      }
      if (selected.length) bumpNotificationRevision(transaction, "order");
      return selected.length;
    });
    return NextResponse.json({ success: true, deleted });
  } catch (error) {
    console.error("Approved test order cleanup failed:", error);
    return NextResponse.json({ error: "Cleanup could not be completed safely. No changes were committed. Please retry or review the orders." }, { status: 409 });
  }
}
