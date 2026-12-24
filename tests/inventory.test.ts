import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyChanges, countIn, countedQuantity, crateIdsToCount, mergeChange } from '../shared/inventory.ts';
import type { InventoryChange, Product } from '../shared/types.ts';

function product(id: number, crateIds: number[]): Product {
  return {
    id,
    name: `Produit ${id}`,
    categoryId: null,
    unit: '',
    quantity: 0,
    wantedQuantity: 1,
    shopLinks: [],
    crateIds,
    updatedByName: null,
    updatedAt: '2026-12-24T10:00:00.000Z',
  };
}

function change(productId: number, crateId: number | null, taps: number, reset = false): InventoryChange {
  return { productId, crateId, taps, reset };
}

describe('crateIdsToCount', () => {
  const crates = [
    { id: 2, name: 'Caisse 2', position: 0 },
    { id: 1, name: 'Caisse 1', position: 1 },
    { id: 3, name: 'Vide', position: 2 },
  ];

  it('leaves out empty crates and keeps the order', () => {
    assert.deepEqual(crateIdsToCount(crates, [product(1, [1]), product(2, [1, 2])]), [2, 1]);
  });

  it('ends with the products in no crate', () => {
    assert.deepEqual(crateIdsToCount(crates, [product(1, [1]), product(2, [])]), [1, null]);
    assert.deepEqual(crateIdsToCount([], [product(1, [])]), [null]);
    assert.deepEqual(crateIdsToCount(crates, []), []);
  });
});

describe('countedQuantity', () => {
  const counts = [
    { productId: 1, crateId: 1, quantity: 2 },
    { productId: 1, crateId: 2, quantity: 3 },
    { productId: 1, crateId: null, quantity: 10 },
    { productId: 2, crateId: 1, quantity: 7 },
  ];

  it('adds up the crates of the product', () => {
    assert.equal(countedQuantity(counts, product(1, [1, 2])), 5);
  });

  it('ignores the crates the product is no longer in', () => {
    assert.equal(countedQuantity(counts, product(1, [2])), 3);
    assert.equal(countedQuantity(counts, product(1, [])), 10);
  });

  it('is 0 for a product nobody counted', () => {
    assert.equal(countedQuantity(counts, product(3, [1])), 0);
  });
});

describe('mergeChange', () => {
  it('groups the taps on one product, crate by crate', () => {
    let changes: InventoryChange[] = [];
    for (const next of [change(1, 1, 1), change(1, 1, 1), change(1, 2, 1), change(1, null, 1), change(1, 1, 1)]) {
      changes = mergeChange(changes, next);
    }
    assert.deepEqual(changes, [change(1, 2, 1), change(1, null, 1), change(1, 1, 3)]);
  });

  it('forgets the taps before a reset and keeps those after', () => {
    let changes = [change(1, 1, 4)];
    changes = mergeChange(changes, change(1, 1, 0, true));
    changes = mergeChange(changes, change(1, 1, 1));
    assert.deepEqual(changes, [change(1, 1, 1, true)]);
  });
});

describe('applyChanges', () => {
  it('adds the taps to the counts, after a reset if any', () => {
    const counts = applyChanges(
      [{ productId: 1, crateId: 1, quantity: 4 }],
      [change(1, 1, 2), change(1, 2, 1), change(1, 1, 1, true)],
    );
    assert.equal(countIn(counts, 1, 1), 1);
    assert.equal(countIn(counts, 1, 2), 1);
    assert.equal(countIn(counts, 2, 1), 0);
  });
});
