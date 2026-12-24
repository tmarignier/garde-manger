import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { openDatabase } from '../server/database.ts';
import { createApp } from '../server/server.ts';
import { countIn } from '../shared/inventory.ts';
import type {
  Crate,
  Inventory,
  InventoryResponse,
  Product,
  ProductHistoryResponse,
  ShoppingListResponse,
} from '../shared/types.ts';
import { Device } from './helpers.ts';

describe('inventory API', () => {
  let db: DatabaseSync;
  let server: Server;
  let device: Device;
  let crates: [number, number];
  let batch = 0;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    server = createApp({ db, publicDir: '/nonexistent' });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    device = new Device(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    await post('/api/setup', { name: 'Léa', password: 'lea-password' }, 200);
    crates = [await createCrate('Caisse 1'), await createCrate('Caisse 2')];
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  async function post(path: string, body: unknown, status: number): Promise<unknown> {
    const response = await device.request('POST', path, body);
    assert.equal(response.status, status, `${path} ${JSON.stringify(response.body)}`);
    return response.body;
  }

  async function createCrate(name: string): Promise<number> {
    return ((await post('/api/crates', { name }, 201)) as { crate: Crate }).crate.id;
  }

  async function createProduct(name: string, crateIds: number[], quantity = 0, wantedQuantity = 5): Promise<number> {
    const body = { name, categoryId: null, unit: '', quantity, wantedQuantity, crateIds };
    return ((await post('/api/products', body, 201)) as { product: Product }).product.id;
  }

  async function start(replaces: number | null = null): Promise<number> {
    return inventoryOf(await post('/api/inventory', { replaces }, 201)).id;
  }

  function inventoryOf(body: unknown): Inventory {
    const { inventory } = body as InventoryResponse;
    assert.ok(inventory !== null);
    return inventory;
  }

  async function current(): Promise<InventoryResponse> {
    return (await device.request('GET', '/api/inventory')).body as InventoryResponse;
  }

  function tap(inventoryId: number, productId: number, crateId: number | null, taps: number, reset = false): Promise<unknown> {
    const changes = [{ productId, crateId, taps, reset }];
    return post('/api/inventory/counts', { inventoryId, batchId: `batch-${++batch}`, changes }, 200);
  }

  async function quantities(): Promise<Record<string, number>> {
    const { products } = (await device.request('GET', '/api/products')).body as { products: Product[] };
    return Object.fromEntries(products.map((product) => [product.name, product.quantity]));
  }

  async function toBuy(): Promise<Record<string, number>> {
    const { items } = (await device.request('GET', '/api/shopping-list')).body as ShoppingListResponse;
    return Object.fromEntries(items.map((item) => [item.product.name, item.quantityToBuy]));
  }

  it('requires a session', async () => {
    const anonymous = new Device(device.baseUrl);
    assert.equal((await anonymous.request('GET', '/api/inventory')).status, 401);
    assert.equal((await anonymous.request('POST', '/api/inventory', { replaces: null })).status, 401);
  });

  it('counts by crate without touching the stock, then applies the totals', async () => {
    assert.deepEqual(await current(), { inventory: null, checkedProductCount: 0 });
    const pasta = await createProduct('Pâtes', crates, 4);
    const rice = await createProduct('Riz', [crates[0]], 1, 2);
    const candles = await createProduct('Piles', [], 3, 3);
    const id = await start();
    await tap(id, pasta, crates[0], 2);
    await tap(id, pasta, crates[1], 1);
    await tap(id, rice, crates[0], 9);
    await tap(id, rice, crates[0], 2, true);
    const body = await tap(id, candles, null, 3);
    assert.equal(countIn(inventoryOf(body).counts, rice, crates[0]), 2);
    assert.equal(inventoryOf(body).pending, true);
    assert.deepEqual(await quantities(), { Pâtes: 4, Piles: 3, Riz: 1 });

    const applied = inventoryOf(await post('/api/inventory/apply', { inventoryId: id }, 200));
    assert.equal(applied.pending, false);
    assert.notEqual(applied.appliedAt, null);
    assert.deepEqual(await quantities(), { Pâtes: 3, Piles: 3, Riz: 2 });
    assert.deepEqual(await toBuy(), { Pâtes: 2 });

    // Only the products whose quantity changed get an event.
    const history = async (product: number): Promise<unknown[]> =>
      ((await device.request('GET', `/api/products/${product}/history`)).body as ProductHistoryResponse).events.map(
        (event) => [event.kind, event.quantityBefore, event.quantityAfter],
      );
    assert.deepEqual((await history(pasta))[0], ['counted', 4, 3]);
    assert.deepEqual(await history(candles), [['created', null, 3]]);
  });

  it('gives 0 to what nobody counted and names the crates not done', async () => {
    const pasta = await createProduct('Pâtes', [crates[0]], 4);
    await createProduct('Riz', [crates[1]], 4);
    await createProduct('Piles', [], 4);
    const id = await start();
    assert.deepEqual((await current()).inventory?.missingCrateIds, [crates[0], crates[1], null]);
    await tap(id, pasta, crates[0], 4);
    for (const crateId of [crates[0], null, null]) {
      await post('/api/inventory/done-crates', { inventoryId: id, crateId }, 200);
    }
    const { inventory } = await current();
    assert.deepEqual(inventory?.doneCrateIds, [null, crates[0]]);
    assert.deepEqual(inventory?.missingCrateIds, [crates[1]]);
    await post('/api/inventory/apply', { inventoryId: id }, 200);
    assert.deepEqual(await quantities(), { Pâtes: 4, Piles: 0, Riz: 0 });
  });

  it('adds up two phones and counts a batch sent twice only once', async () => {
    const pasta = await createProduct('Pâtes', [crates[0]]);
    const id = await start();
    const request = {
      inventoryId: id,
      batchId: 'same',
      changes: [{ productId: pasta, crateId: crates[0], reset: false, taps: 2 }],
    };
    await post('/api/inventory/counts', request, 200);
    await post('/api/inventory/counts', request, 200);
    const body = await tap(id, pasta, crates[0], 1);
    assert.equal(countIn(inventoryOf(body).counts, pasta, crates[0]), 3);
  });

  it('can be corrected until a purchase is validated, then is closed', async () => {
    const pasta = await createProduct('Pâtes', [crates[0]]);
    const id = await start();
    await tap(id, pasta, crates[0], 1);
    await post('/api/inventory/apply', { inventoryId: id }, 200);
    assert.deepEqual(await toBuy(), { Pâtes: 4 });
    assert.equal(inventoryOf(await tap(id, pasta, crates[0], 1)).pending, true);
    await post('/api/inventory/apply', { inventoryId: id }, 200);
    assert.deepEqual(await toBuy(), { Pâtes: 3 });

    // An extra item alone does not change the stock.
    await post('/api/shopping-list/purchases', { purchases: [], extraItemIds: [] }, 200);
    assert.equal((await current()).inventory?.id, id);

    await post('/api/shopping-list/purchases', { purchases: [{ productId: pasta, quantity: 3 }], extraItemIds: [] }, 200);
    assert.equal((await current()).inventory, null);
    assert.deepEqual(await quantities(), { Pâtes: 5 });
    await post('/api/inventory/apply', { inventoryId: id }, 409);
    assert.deepEqual(await quantities(), { Pâtes: 5 });

    // The next one starts at 0, with an id old taps cannot match.
    const next = await start();
    assert.notEqual(next, id);
    assert.deepEqual((await current()).inventory?.counts, []);
    const late = [{ productId: pasta, crateId: crates[0], reset: false, taps: 1 }];
    await post('/api/inventory/counts', { inventoryId: id, batchId: 'late', changes: late }, 409);
  });

  it('only replaces the inventory the device shows', async () => {
    const first = await start();
    await post('/api/inventory', { replaces: null }, 409);
    const second = await start(first);
    await post('/api/inventory', { replaces: first }, 409);
    assert.equal((await current()).inventory?.id, second);
  });

  it('does not start while purchases are checked but not validated', async () => {
    const pasta = await createProduct('Pâtes', [crates[0]]);
    await device.request('PUT', `/api/shopping-list/checks/${pasta}`, { quantity: 5 });
    assert.equal((await current()).checkedProductCount, 1);
    await post('/api/inventory', { replaces: null }, 409);
    await device.request('DELETE', `/api/shopping-list/checks/${pasta}`);
    await start();
  });

  it('skips products and crates deleted meanwhile', async () => {
    const pasta = await createProduct('Pâtes', crates);
    const rice = await createProduct('Riz', [crates[0]]);
    const id = await start();
    await tap(id, pasta, crates[1], 2);
    await tap(id, rice, crates[0], 1);
    await device.request('DELETE', `/api/crates/${crates[1]}`);
    await device.request('DELETE', `/api/products/${rice}`);
    await tap(id, pasta, crates[1], 1);
    await tap(id, rice, crates[0], 1);
    assert.deepEqual((await current()).inventory?.counts, []);
    await post('/api/inventory/done-crates', { inventoryId: id, crateId: crates[1] }, 404);
    await post('/api/inventory/apply', { inventoryId: id }, 200);
  });

  it('validates requests', async () => {
    const pasta = await createProduct('Pâtes', [crates[0]]);
    const id = await start();
    const change = { productId: pasta, crateId: crates[0], reset: false, taps: 1 };
    const valid = { inventoryId: id, batchId: 'x', changes: [change] };
    const invalid = [
      {},
      { ...valid, inventoryId: 'x' },
      { ...valid, batchId: '' },
      { ...valid, changes: undefined },
      { ...valid, changes: [{ ...change, taps: -1 }] },
      { ...valid, changes: [{ ...change, taps: 0.5 }] },
      { ...valid, changes: [{ ...change, reset: undefined }] },
      { ...valid, changes: [{ ...change, crateId: undefined }] },
    ];
    for (const body of invalid) {
      await post('/api/inventory/counts', body, 400);
    }
    await post('/api/inventory', {}, 400);
    await post('/api/inventory/apply', {}, 400);
  });
});
