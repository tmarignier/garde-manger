// Product and stock rules shared by the server (validation) and the client
// (forms, list). They depend on neither HTTP nor SQLite.

import type { Category, Product, ShopLink } from './types.ts';

export const PRODUCT_NAME_MAX_LENGTH = 100;
export const CATEGORY_NAME_MAX_LENGTH = 50;
export const CRATE_NAME_MAX_LENGTH = 50;
export const UNIT_MAX_LENGTH = 30;
export const QUANTITY_MAX = 1_000_000;
export const SHOP_URL_MAX_LENGTH = 2000;
export const SHOP_LINK_LABEL_MAX_LENGTH = 50;
export const SHOP_LINKS_MAX = 10;

// Quantities keep three decimals (grams for a kilo), which also removes
// floating point noise such as 0.1 + 0.2 = 0.30000000000000004.
export function roundQuantity(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function isValidQuantity(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= QUANTITY_MAX;
}

export function isValidDelta(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0 && Math.abs(value) <= QUANTITY_MAX;
}

// A target below the minimum would leave the product on the shopping list
// right after buying it.
export function isValidTarget(minQuantity: number, targetQuantity: number | null): boolean {
  return targetQuantity === null || targetQuantity >= minQuantity;
}

// The quantity after an adjustment. Stock never goes below zero: removing a
// packet that was not counted leaves the product at 0.
export function applyAdjustment(quantity: number, delta: number): number {
  return Math.min(QUANTITY_MAX, Math.max(0, roundQuantity(quantity + delta)));
}

// Returns the trimmed text, or null when it is empty (unless allowed) or too long.
export function normalizeText(value: string, maxLength: number, allowEmpty = false): string | null {
  const text = value.normalize('NFC').trim();
  if (text.length > maxLength || (text.length === 0 && !allowEmpty)) {
    return null;
  }
  return text;
}

// Reads the link to a product's page on an online shop. A link typed without
// 'https://' gets it. Only web links are accepted: a javascript: link would
// run code when tapped. Returns the link, or null when it is not a web link.
export function parseShopUrl(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed.length > SHOP_URL_MAX_LENGTH) {
    return null;
  }
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    const isWeb = url.protocol === 'https:' || url.protocol === 'http:';
    return isWeb && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

// The shop's name shown on the link's button: 'lafourche.fr' for
// 'https://www.lafourche.fr/products/pates'.
export function shopName(shopUrl: string): string {
  return new URL(shopUrl).hostname.replace(/^www\./, '');
}

// The text of a link's button in the shopping list.
export function shopLinkText(link: ShopLink): string {
  return link.label === '' ? `Ouvrir sur ${shopName(link.url)}` : `${link.label} · ${shopName(link.url)}`;
}

// Reads a quantity typed in a form, where French users write a decimal comma
// ('1,5'). Returns null when it is not a valid quantity.
export function parseQuantity(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(normalized)) {
    return null;
  }
  const value = roundQuantity(Number(normalized));
  return isValidQuantity(value) ? value : null;
}

// The key a search compares names by: 'Pâtes' matches 'pates'.
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('fr')
    .trim();
}

// Every word of the search must appear, in any order, in the product's name or
// in its category's name: 'basmati riz' finds 'Riz basmati', and 'surgelés'
// finds every product of the « Surgelés » category.
export function matchesSearch(product: Product, search: string, categoryName = ''): boolean {
  const text = `${searchKey(product.name)} ${searchKey(categoryName)}`;
  return searchKey(search)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

// The category a list is narrowed to: 'all' shows every product, null only
// the products without a category.
export type CategoryFilter = 'all' | number | null;

export function matchesCategory(product: Product, filter: CategoryFilter): boolean {
  return filter === 'all' || product.categoryId === filter;
}

export function isBelowMinimum(product: Product): boolean {
  return product.quantity < product.minQuantity;
}

export function isOutOfStock(product: Product): boolean {
  return product.quantity <= 0;
}

export function hasShopLink(product: Product): boolean {
  return product.shopLinks.length > 0;
}

// What the stock list is narrowed to: a category, the products below their
// minimum ('low'), the products out of stock ('out'), the products the family
// uses most ('frequent', whose ids are given) or the products without an online
// order link yet ('nolink').
export type StockFilter = CategoryFilter | 'low' | 'out' | 'frequent' | 'nolink';

export function matchesStockFilter(
  product: Product,
  filter: StockFilter,
  frequentIds: ReadonlySet<number> = new Set(),
): boolean {
  if (filter === 'low') {
    return isBelowMinimum(product);
  }
  if (filter === 'out') {
    return isOutOfStock(product);
  }
  if (filter === 'frequent') {
    return frequentIds.has(product.id);
  }
  if (filter === 'nolink') {
    return !hasShopLink(product);
  }
  return matchesCategory(product, filter);
}

export type ProductGroup = {
  // Null for the products without a category, listed last.
  category: Category | null;
  products: Product[];
};

// Groups products by category, in category order, with products sorted by
// name. Categories without products are left out.
export function groupProducts(products: readonly Product[], categories: readonly Category[]): ProductGroup[] {
  const sortedCategories = [...categories].sort((a, b) => a.position - b.position || compareNames(a.name, b.name));
  const groups: ProductGroup[] = [...sortedCategories, null].map((category) => ({ category, products: [] }));
  const byCategoryId = new Map(groups.map((group) => [group.category?.id ?? null, group]));
  const uncategorized = groups[groups.length - 1];

  for (const product of products) {
    const group = byCategoryId.get(product.categoryId) ?? uncategorized;
    group?.products.push(product);
  }
  for (const group of groups) {
    group.products.sort((a, b) => compareNames(a.name, b.name));
  }
  return groups.filter((group) => group.products.length > 0);
}

export function compareNames(a: string, b: string): number {
  return a.localeCompare(b, 'fr', { sensitivity: 'base' });
}
