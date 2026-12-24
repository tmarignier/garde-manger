import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextToOrder, orderQueue, orderShop } from '../shared/online-order.ts';
import type { Category, ShoppingListItem } from '../shared/types.ts';

const categories: Category[] = [
  { id: 1, name: 'Boissons', position: 1 },
  { id: 2, name: 'Épicerie', position: 0 },
];

function item(id: number, name: string, categoryId: number | null, urls: string[], bought: number | null = null): ShoppingListItem {
  return {
    product: {
      id,
      name,
      categoryId,
      unit: '',
      quantity: 0,
      wantedQuantity: 2,
      shopLinks: urls.map((url) => ({ label: '', url })),
      crateIds: [],
      updatedByName: null,
      updatedAt: '2026-12-24T10:00:00.000Z',
    },
    quantityToBuy: 2,
    boughtQuantity: bought,
  };
}

describe('orderQueue', () => {
  it('follows the list, without checked products, and ends with those without a link', () => {
    const queue = orderQueue(
      [
        item(1, 'Café', 1, ['https://lafourche.fr/cafe']),
        item(2, 'Chapelure', 2, []),
        item(3, 'Riz', 2, ['https://lafourche.fr/riz']),
        item(4, 'Pâtes', 2, ['https://lafourche.fr/pates']),
        item(5, 'Sel', 2, ['https://lafourche.fr/sel'], 1),
        item(6, 'Piles', null, ['https://lafourche.fr/piles']),
      ],
      categories,
    );
    assert.deepEqual(queue, [4, 3, 1, 6, 2]);
  });
});

describe('nextToOrder', () => {
  it('skips what is dealt with, then ends', () => {
    const done = new Set([2, 3]);
    assert.equal(nextToOrder([1, 2, 3, 4], 1, (id) => done.has(id)), 3);
    assert.equal(nextToOrder([1, 2, 3], 1, (id) => done.has(id)), 3);
    assert.equal(nextToOrder([], 0, () => false), 0);
  });
});

describe('orderShop', () => {
  it('names the shop when every link goes to the same one', () => {
    const items = [item(1, 'Riz', 1, ['https://www.lafourche.fr/riz', 'https://lafourche.fr/riz-2']), item(2, 'Sel', 1, [])];
    assert.equal(orderShop(items)?.name, 'La Fourche');
    assert.deepEqual(orderShop([item(1, 'Riz', 1, ['https://drive.example/riz'])]), {
      name: 'drive.example',
      url: 'https://drive.example/',
      cartUrl: null,
    });
  });

  it('is null without a link or with several shops', () => {
    assert.equal(orderShop([item(1, 'Riz', 1, [])]), null);
    assert.equal(orderShop([item(1, 'Riz', 1, ['https://lafourche.fr/a', 'https://drive.example/a'])]), null);
  });
});
