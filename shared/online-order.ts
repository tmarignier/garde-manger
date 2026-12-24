// Rules of the guided online order: which product to show next, and the shops
// the app knows by name. They depend on neither HTTP nor the browser.

import { groupProducts, hasShopLink, shopName } from './products.ts';
import type { Category, ShoppingListItem } from './types.ts';

export type Shop = { name: string; url: string; cartUrl: string | null };

const KNOWN_SHOPS: Readonly<Record<string, Omit<Shop, 'url'>>> = {
  'lafourche.fr': { name: 'La Fourche', cartUrl: 'https://lafourche.fr/cart' },
};

// The shop every link of the list goes to, or null when there are several.
export function orderShop(items: readonly ShoppingListItem[]): Shop | null {
  const hosts = new Set(items.flatMap((item) => item.product.shopLinks.map((link) => shopName(link.url))));
  const [host] = hosts;
  if (host === undefined || hosts.size > 1) {
    return null;
  }
  return { ...(KNOWN_SHOPS[host] ?? { name: host, cartUrl: null }), url: `https://${host}/` };
}

// The ids of the products still to order, in the order of the list. Those
// without a link come last: finding their page takes longer.
export function orderQueue(items: readonly ShoppingListItem[], categories: readonly Category[]): number[] {
  const products = groupProducts(
    items.filter((item) => item.boughtQuantity === null).map((item) => item.product),
    categories,
  ).flatMap((group) => group.products);
  return [...products.filter(hasShopLink), ...products.filter((product) => !hasShopLink(product))].map(
    (product) => product.id,
  );
}

// The position of the next product to deal with, from `start`; the length of
// the queue when nothing is left.
export function nextToOrder(queue: readonly number[], start: number, dealtWith: (id: number) => boolean): number {
  const index = queue.findIndex((id, position) => position >= start && !dealtWith(id));
  return index === -1 ? queue.length : index;
}
