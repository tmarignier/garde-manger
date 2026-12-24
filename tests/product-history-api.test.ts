import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { migrate, migrations, openDatabase } from '../server/database.ts';
import type { Category, Product, ProductEvent, ProductHistoryResponse, ProductRequest, User } from '../shared/types.ts';
import { Device, createTestApp } from './helpers.ts';

describe('product history API', () => {
  let db: DatabaseSync;
  let server: Server;
  let thibault: Device;
  let lea: Device;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    server = createTestApp(db);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    thibault = new Device(baseUrl, 'Thibault');
    lea = new Device(baseUrl, 'Léa');
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  const pasta: ProductRequest = {
    name: 'Pâtes',
    categoryId: null,
    unit: 'paquets',
    quantity: 1,
    wantedQuantity: 1,
  };

  async function createProduct(device: Device, fields: Partial<ProductRequest> = {}): Promise<Product> {
    const response = await device.request('POST', '/api/products', { ...pasta, ...fields });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return (response.body as { product: Product }).product;
  }

  async function history(id: number, query = ''): Promise<ProductHistoryResponse> {
    const response = await thibault.request('GET', `/api/products/${id}/history${query}`);
    assert.equal(response.status, 200, JSON.stringify(response.body));
    return response.body as ProductHistoryResponse;
  }

  // Oldest first, to read like the story of the product.
  async function story(id: number): Promise<Partial<ProductEvent>[]> {
    return (await history(id)).events
      .map(({ kind, userName, quantityBefore, quantityAfter, changes }) => ({
        kind,
        userName,
        quantityBefore,
        quantityAfter,
        changes,
      }))
      .reverse();
  }

  it('requires a session', async () => {
    const anonymous = new Device(thibault.baseUrl, null);
    assert.equal((await anonymous.request('GET', '/api/products/1/history')).status, 401);
  });

  it('records who changed what in a product', async () => {
    const category = (await thibault.request('POST', '/api/categories', { name: 'Épicerie' })).body as {
      category: Category;
    };
    const product = await createProduct(thibault);
    const edit = { ...pasta, categoryId: category.category.id, wantedQuantity: 4 };
    delete (edit as Partial<ProductRequest>).quantity;
    assert.equal((await thibault.request('PUT', `/api/products/${product.id}`, edit)).status, 200);
    // Saving the form again without changes records nothing.
    assert.equal((await thibault.request('PUT', `/api/products/${product.id}`, edit)).status, 200);
    assert.equal((await lea.request('PUT', `/api/products/${product.id}`, { ...edit, quantity: 3 })).status, 200);
    const purchase = { purchases: [{ productId: product.id, quantity: 1.5 }], extraItemIds: [] };
    assert.equal((await lea.request('POST', '/api/shopping-list/purchases', purchase)).status, 200);

    assert.deepEqual(await story(product.id), [
      {
        kind: 'created',
        userName: 'Thibault',
        quantityBefore: null,
        quantityAfter: 1,
        changes: [
          { field: 'name', before: null, after: 'Pâtes' },
          { field: 'unit', before: null, after: 'paquets' },
          { field: 'wantedQuantity', before: null, after: 1 },
        ],
      },
      {
        kind: 'edited',
        userName: 'Thibault',
        quantityBefore: null,
        quantityAfter: null,
        changes: [
          { field: 'categoryName', before: null, after: 'Épicerie' },
          { field: 'wantedQuantity', before: 1, after: 4 },
        ],
      },
      { kind: 'edited', userName: 'Léa', quantityBefore: 1, quantityAfter: 3, changes: [] },
      { kind: 'purchased', userName: 'Léa', quantityBefore: 3, quantityAfter: 4.5, changes: [] },
    ]);
  });

  it('keeps the history of a deleted product, and never gives its id to a new one', async () => {
    const product = await createProduct(thibault);
    assert.equal((await lea.request('DELETE', `/api/products/${product.id}`)).status, 204);
    const events = (await history(product.id)).events;
    assert.deepEqual(
      events.map((event) => [event.kind, event.userName, event.productName, event.quantityBefore]),
      [
        ['deleted', 'Léa', 'Pâtes', 1],
        ['created', 'Thibault', 'Pâtes', null],
      ],
    );
    const next = await createProduct(thibault, { name: 'Riz' });
    assert.notEqual(next.id, product.id);
    assert.equal((await history(next.id)).events.length, 1);
  });

  it('records the category by its name at the time', async () => {
    const response = await thibault.request('POST', '/api/categories', { name: 'Épicerie' });
    const category = (response.body as { category: Category }).category;
    const product = await createProduct(thibault, { categoryId: category.id });
    assert.equal((await thibault.request('PUT', `/api/categories/${category.id}`, { name: 'Épicerie salée' })).status, 200);
    const events = (await history(product.id)).events;
    assert.equal(events.length, 1);
    assert.deepEqual(
      events[0]?.changes.find((change) => change.field === 'categoryName'),
      { field: 'categoryName', before: null, after: 'Épicerie' },
    );
  });

  it('pages through the history, most recent first', async () => {
    const product = await createProduct(thibault);
    for (let i = 0; i < 55; i++) {
      const edit = { ...pasta, quantity: i + 2 };
      assert.equal((await thibault.request('PUT', `/api/products/${product.id}`, edit)).status, 200);
    }
    const first = await history(product.id);
    assert.equal(first.events.length, 50);
    assert.equal(first.hasMore, true);
    assert.equal(first.events[0]?.quantityAfter, 56);
    const last = first.events.at(-1);
    assert.ok(last !== undefined);
    const second = await history(product.id, `?before=${last.id}`);
    assert.equal(second.events.length, 6);
    assert.equal(second.hasMore, false);
    assert.equal(second.events.at(-1)?.kind, 'created');
  });

  it('answers 404 for an unknown product and 400 for an invalid page', async () => {
    assert.equal((await thibault.request('GET', '/api/products/999/history')).status, 404);
    const product = await createProduct(thibault);
    assert.equal((await thibault.request('GET', `/api/products/${product.id}/history?before=abc`)).status, 400);
  });

  it('records nothing for a refused change', async () => {
    const product = await createProduct(thibault);
    const invalid = { ...pasta, wantedQuantity: -1 };
    assert.equal((await thibault.request('PUT', `/api/products/${product.id}`, invalid)).status, 400);
    assert.equal((await thibault.request('PUT', '/api/products/999', pasta)).status, 404);
    assert.equal((await thibault.request('DELETE', '/api/products/999')).status, 404);
    assert.equal((await history(product.id)).events.length, 1);
    assert.equal((await thibault.request('GET', '/api/products/999/history')).status, 404);
  });

  it('still shows the changes made with the former + and − buttons', async () => {
    const product = await createProduct(thibault);
    db.prepare(
      `INSERT INTO product_events (product_id, product_name, kind, user_name, quantity_before, quantity_after, changes, created_at)
       VALUES (?, 'Pâtes', 'adjusted', 'Léa', 1, 0, '[]', ?)`,
    ).run(product.id, new Date().toISOString());
    assert.deepEqual((await story(product.id)).at(-1), {
      kind: 'adjusted',
      userName: 'Léa',
      quantityBefore: 1,
      quantityAfter: 0,
      changes: [],
    });
  });
});

describe('product history migration', () => {
  it('adds the history to a database of version 4 and keeps its products', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db, migrations.slice(0, 4));
    db.prepare("INSERT INTO products (name, quantity) VALUES ('Pâtes', 2)").run();
    migrate(db);
    assert.deepEqual(
      db.prepare('SELECT name, quantity FROM products').all().map((row) => ({ ...row })),
      [{ name: 'Pâtes', quantity: 2 }],
    );
    assert.deepEqual({ ...db.prepare('SELECT count(*) AS count FROM product_events').get() }, { count: 0 });
    db.close();
  });
});
