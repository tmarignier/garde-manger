// Shopping list rules. They depend on neither HTTP nor SQLite.

import { compareNames, isBelowWanted, roundQuantity } from '../shared/products.ts';
import type { Product, ShoppingListItem } from '../shared/types.ts';

// What to buy to get back to the wanted quantity.
export function quantityToBuy(product: Product): number {
  return Math.max(0, roundQuantity(product.wantedQuantity - product.quantity));
}

// The products below their wanted quantity, sorted by name, with the quantity to buy.
// `checks` gives the bought quantity of each checked product: a checked product
// stays on the list until the purchases are validated, even when it is no
// longer below it, because it was ordered or is already in the cart.
export function computeShoppingList(
  products: readonly Product[],
  checks: ReadonlyMap<number, number> = new Map(),
): ShoppingListItem[] {
  return products
    .filter((product) => isBelowWanted(product) || checks.has(product.id))
    .map((product) => ({
      product,
      quantityToBuy: quantityToBuy(product),
      boughtQuantity: checks.get(product.id) ?? null,
    }))
    .sort((a, b) => compareNames(a.product.name, b.product.name));
}
