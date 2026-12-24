// Rules of the inventory (counting what is left, crate by crate), shared by the
// server and the client. They depend on neither HTTP nor SQLite.

import { QUANTITY_MAX } from './products.ts';
import type { Crate, InventoryChange, InventoryCount, Product } from './types.ts';

// The most changes one request can carry.
export const INVENTORY_CHANGES_MAX = 1000;

// The products of a crate; null for those in no crate.
export function productsInCrate(products: readonly Product[], crateId: number | null): Product[] {
  return products.filter((product) =>
    crateId === null ? product.crateIds.length === 0 : product.crateIds.includes(crateId),
  );
}

// The crates to count, in order: those with products, then null when some
// products are in no crate.
export function crateIdsToCount(crates: readonly Crate[], products: readonly Product[]): (number | null)[] {
  return [...crates.map((crate) => crate.id), null].filter((id) => productsInCrate(products, id).length > 0);
}

export function countIn(counts: readonly InventoryCount[], productId: number, crateId: number | null): number {
  return counts.find((count) => count.productId === productId && count.crateId === crateId)?.quantity ?? 0;
}

// What is left of a product: the sum of the crates it is in now. A count made
// in a crate the product has left since is ignored, as the screen no longer
// shows it.
export function countedQuantity(counts: readonly InventoryCount[], product: Product): number {
  const crateIds = product.crateIds.length === 0 ? [null] : product.crateIds;
  const total = crateIds.reduce<number>((sum, crateId) => sum + countIn(counts, product.id, crateId), 0);
  return Math.min(QUANTITY_MAX, total);
}

// The count after a change: back to 0 first when it is a reset, then the taps.
export function applyChange(quantity: number, change: Pick<InventoryChange, 'reset' | 'taps'>): number {
  return Math.min(QUANTITY_MAX, (change.reset ? 0 : quantity) + change.taps);
}

function sameCell(a: Pick<InventoryChange, 'productId' | 'crateId'>, b: Pick<InventoryChange, 'productId' | 'crateId'>): boolean {
  return a.productId === b.productId && a.crateId === b.crateId;
}

// Adds a change to those waiting to be sent, one per product and crate: quick
// taps become one change, and a reset forgets the taps made before it.
export function mergeChange(changes: readonly InventoryChange[], next: InventoryChange): InventoryChange[] {
  const previous = changes.find((change) => sameCell(change, next));
  const merged =
    previous === undefined || next.reset
      ? next
      : { ...previous, taps: Math.min(QUANTITY_MAX, previous.taps + next.taps) };
  return [...changes.filter((change) => !sameCell(change, next)), merged];
}

// The counts once the changes are applied.
export function applyChanges(counts: readonly InventoryCount[], changes: readonly InventoryChange[]): InventoryCount[] {
  let result = [...counts];
  for (const change of changes) {
    const { productId, crateId } = change;
    const quantity = applyChange(countIn(result, productId, crateId), change);
    result = [...result.filter((count) => !sameCell(count, change)), { productId, crateId, quantity }];
  }
  return result;
}
