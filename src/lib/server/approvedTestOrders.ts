import { createHash } from "node:crypto";

// One-time historical cleanup: the user confirmed these 13 order
// references are tests. Digests avoid publishing order identifiers in source.
const approvedReferenceHashes = new Set([
  "206610cd059d68b709b0b55c63186df599b858a9694e2acbffb1e96d30b5ebef",
  "18f05cf612414ed9a3155715cabe798422ecb78381e2030ffe958492fddff8f2",
  "316689857b2e2128cbd0379c37fd6edd1985e6967730889baa92d3f7691e67bb",
  "34cc04329c65e595900dbca43a17d7c9b6baa730f59519a0d5445bb91a6b2cb6",
  "62bf141a2658f1ed9de189a754850d402907656d4da369581d1e3c0b62e2cab4",
  "5e2646735bd9f0b277a3b21853180e9a19ba074dbaa566d4680df5f9a6ac24ef",
  "ca6a821900d1a47100f56e44d416bb534176bba4f00cff7d95d6b355ac08e4aa",
  "0d0de1289dc8765e2d46c936a0b2db8b91811da80a84908c8f22ebbbbd1777db",
  "2ad4e4b044f55d358b6436438ae6add771f77e427852f86ed013ee31aebc5d92",
  "c460feefb7dee330e9689629356ed4112f0b39564f51e9e22b4ee5d592c1a154",
  "8cd028155698082cc18c6a8c70b1c188f4b7fd556a8a3d608cf8750071da5fc4",
  "147589953863286dd023e9a15be1d16c95f1f8ab1ca3d1431518579dd3997842",
  "f580e1f270d41a0982dffda4eee002779c0bff377a15edb8b1c8c76ef6dd9f6a",
]);
const retainedReferenceHash = "8e12a995f7c7499b76946c63313960e4bbae3e9581bd9dfea2292a88ef02641b";
const hash = (value: unknown) => typeof value === "string" ? createHash("sha256").update(value).digest("hex") : "";
type OrderData = { reference?: unknown; customer?: { name?: unknown; email?: unknown }; delivery?: { recipientName?: unknown } };
type OrderRecord = { id: string; data: OrderData };
const namesKelvin = (data: OrderData) =>
  [data.customer?.name, data.customer?.email, data.delivery?.recipientName].some(value =>
    typeof value === "string" && value.toLowerCase().includes("kelvin"));

export function planApprovedTestCleanup<T extends OrderRecord>(orders: T[]) {
  const retained = orders.filter(order => hash(order.data.reference) === retainedReferenceHash);
  if (retained.length !== 1 || !namesKelvin(retained[0].data)) {
    throw new Error("The protected Kelvin order could not be verified. No records deleted.");
  }
  const approved = orders.filter(order => approvedReferenceHashes.has(hash(order.data.reference)));
  if (approved.some(order => namesKelvin(order.data)) ||
      new Set(approved.map(order => hash(order.data.reference))).size !== approved.length) {
    throw new Error("An approved reference is duplicated or belongs to Kelvin. No records deleted.");
  }
  return approved;
}
