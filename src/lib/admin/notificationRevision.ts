import { createHash, randomUUID } from "node:crypto";
import type { DocumentReference } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { hasAdminPermission, type AdminRecord } from "@/lib/admin/permissions";

type Scope = "orders" | "catering";
const scopeFor = (type: string): Scope => type === "order" ? "orders" : "catering";
const ref = (scope: Scope) => adminDb.collection("adminNotificationRevisions").doc(scope);

// The documents contain only an opaque UUID. They are server-only under
// existing deny-by-default rules, and atomically updated with notifications.
export function bumpNotificationRevision(writer: {set: (reference: DocumentReference, data: {revision:string}) => unknown}, type: string) {
  writer.set(ref(scopeFor(type)), { revision: randomUUID() });
}

export async function notificationRevision(uid: string, admin: AdminRecord | null) {
  const scopes: Scope[] = [];
  if (hasAdminPermission(admin, "manageOrders")) scopes.push("orders");
  if (hasAdminPermission(admin, "manageCatering")) scopes.push("catering");
  const snapshots = scopes.length ? await adminDb.getAll(...scopes.map(ref)) : [];
  // A missing document is normal until the first notification write. Including
  // identity and permission scope prevents reuse after a role/session change.
  const revision = createHash("sha256").update(JSON.stringify([uid, scopes,
    snapshots.map(snapshot => typeof snapshot.data()?.revision === "string" ? snapshot.data()!.revision : null),
  ])).digest("hex");
  return { revision, allowed: scopes.length > 0 };
}
