/** Extras are quantities per meal. Older carts/orders without quantity mean one. */
export const MAX_ADD_ON_QUANTITY = 99;
export function addOnQuantity(addOn: { quantity?: number }) {
  return addOn.quantity ?? 1;
}
export function addOnCost(addOn: { price: number; quantity?: number }) {
  return Math.round(addOn.price * 100) * addOnQuantity(addOn) / 100;
}
export function addOnLabel(addOn: { name: string; quantity?: number }) {
  const quantity = addOnQuantity(addOn);
  return quantity > 1 ? `${quantity} × ${addOn.name}` : addOn.name;
}
