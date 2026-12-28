import { NextResponse } from "next/server";
import { FieldPath, FieldValue } from "firebase-admin/firestore";

import { adminDb } from "@/lib/firebase/admin";
import { hasAdminPermission, type AdminRecord } from "@/lib/admin/permissions";
import { getAdminAuthorization } from "@/lib/server/requireAdmin";
import { bumpNotificationRevision, notificationRevision } from "@/lib/admin/notificationRevision";
import { adminFailureResponse } from "@/lib/server/adminErrors";

type NotificationType = "order" | "catering" | "gift-box";

function canViewType(type: string, admin: AdminRecord | null) {
  if (type === "order") return hasAdminPermission(admin, "manageOrders");
  return hasAdminPermission(admin, "manageCatering");
}

function timestampValue(value: unknown) {
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return value.toDate().toISOString();
  }

  return null;
}

export async function GET(request: Request) {
  try {
    const { decodedToken, admin } = await getAdminAuthorization(request);
    const { revision, allowed } = await notificationRevision(decodedToken.uid, admin);
    const headers = { "Cache-Control": "private, no-store" };
    const known = new URL(request.url).searchParams.get("revision");
    if (known === revision) return NextResponse.json({ unchanged: true, revision }, {headers});
    if (!allowed) return NextResponse.json({notifications:[], unreadCount:0, revision},{headers});
    // Read the revision BEFORE the list, so a concurrent write can only trigger
    // a harmless extra refresh; it cannot make a new notification disappear.
    const snapshot = await adminDb.collection("adminNotifications").orderBy("createdAt", "desc").limit(50).get();
    const notifications = snapshot.docs.flatMap((document) => {
      const data = document.data();
      const type = data.type as string;
      if (!canViewType(type, admin)) return [];

      return [{
        id: document.id,
        type: type as NotificationType,
        resourceId: typeof data.resourceId === "string" ? data.resourceId : "",
        reference: typeof data.reference === "string" ? data.reference : "",
        requesterName: typeof data.requesterName === "string" ? data.requesterName : null,
        createdAt: timestampValue(data.createdAt),
        read: data.readBy && typeof data.readBy === "object" && (data.readBy as Record<string, unknown>)[decodedToken.uid] === true,
      }];
    });

    return NextResponse.json({ notifications, unreadCount: notifications.filter((notification) => !notification.read).length, revision }, {headers});
  } catch (error) {
    return adminFailureResponse(error, "Notification permission required.");
  }
}

export async function PATCH(request: Request) {
  try {
    const { decodedToken, admin } = await getAdminAuthorization(request);
    const body = await request.json() as { id?: unknown };
    const id = typeof body.id === "string" ? body.id.trim() : "";
    if (!id || !/^(order|catering|gift-box)_[A-Za-z0-9_-]+$/.test(id)) {
      return NextResponse.json({ error: "Invalid notification." }, { status: 400 });
    }

    const marked = await adminDb.runTransaction(async transaction => {
      const notification = await transaction.get(adminDb.collection("adminNotifications").doc(id));
      if (!notification.exists || !canViewType(String(notification.data()?.type || ""), admin)) return false;
      const data = notification.data() || {};
      const readBy = data.readBy && typeof data.readBy === "object" ? data.readBy as Record<string, boolean> : {};
      // Idempotent: reopening a read notification changes neither the note nor
      // the revision. FieldPath preserves every other administrator's receipt.
      if (readBy[decodedToken.uid] === true) return true;
      transaction.update(notification.ref, new FieldPath("readBy", decodedToken.uid), true, "updatedAt", FieldValue.serverTimestamp());
      bumpNotificationRevision(transaction, String(data.type));
      return true;
    });
    if (!marked) return NextResponse.json({ error: "Notification not found." }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    return adminFailureResponse(error, "Notification permission required.");
  }
}
