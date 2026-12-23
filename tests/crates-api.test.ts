import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { openDatabase } from '../server/database.ts';
import { createApp } from '../server/server.ts';
import type { Crate, Product, ProductHistoryResponse } from '../shared/types.ts';
import { Device } from './helpers.ts';

describe('crates API', () => {
  let db: DatabaseSync;
  let server: Server;
  let device: Device;

  beforeEach(async () => {
    db = openDatabase(':memory:');
    server = createApp({ db, publicDir: '/nonexistent' });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    device = new Device(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    assert.equal((await device.request('POST', '/api/setup', { name: 'Léa', password: 'lea-password' })).status, 200);
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  async function createCrate(name: string): Promise<Crate> {
    const response = await device.request('POST', '/api/crates', { name });
    assert.equal(response.status, 201);
    return (response.body as { crate: Crate }).crate;
  }

  function productBody(name: string): Record<string, unknown> {
    return { name, categoryId: null, unit: '', quantity: 2, minQuantity: 1, targetQuantity: null };
  }

  async function createProduct(name: string, crateIds?: number[]): Promise<Product> {
    const response = await device.request('POST', '/api/products', { ...productBody(name), crateIds });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    return (response.body as { product: Product }).product;
  }

  async function crateNames(): Promise<string[]> {
    const response = await device.request('GET', '/api/crates');
    return (response.body as { crates: Crate[] }).crates.map((crate) => crate.name);
  }

  // The crates of each product, by product name.
  async function contents(): Promise<Record<string, number[]>> {
    const response = await device.request('GET', '/api/products');
    const { products } = response.body as { products: Product[] };
    return Object.fromEntries(products.map((product) => [product.name, product.crateIds]));
  }

  it('requires a session', async () => {
    const anonymous = new Device(device.baseUrl);
    assert.equal((await anonymous.request('GET', '/api/crates')).status, 401);
    assert.equal((await anonymous.request('PUT', '/api/crates/1/products', { add: [1] })).status, 401);
  });

  it('adds, renames and refuses duplicate or invalid names', async () => {
    const first = await createCrate(' Caisse 1 ');
    assert.deepEqual([first.name, first.position], ['Caisse 1', 0]);
    const second = await createCrate('Épices');
    assert.equal(second.position, 1);
    assert.equal((await device.request('POST', '/api/crates', { name: 'éPICES' })).status, 409);
    assert.equal((await device.request('POST', '/api/crates', { name: ' ' })).status, 400);
    assert.equal((await device.request('POST', '/api/crates', { name: 'x'.repeat(51) })).status, 400);
    assert.equal((await device.request('PUT', `/api/crates/${first.id}`, { name: 'épices' })).status, 409);
    assert.equal((await device.request('PUT', `/api/crates/${second.id}`, { name: 'ÉPICES' })).status, 200);
    assert.equal((await device.request('PUT', '/api/crates/999', { name: 'Autre' })).status, 404);
    assert.deepEqual(await crateNames(), ['Caisse 1', 'ÉPICES']);
  });

  it('puts the crates in order, keeping one added meanwhile at the end', async () => {
    const [a, b, c] = [await createCrate('A'), await createCrate('B'), await createCrate('C')];
    await createCrate('D');
    const response = await device.request('PUT', '/api/crates/order', { crateIds: [c.id, a.id, b.id] });
    assert.equal(response.status, 200);
    assert.deepEqual(await crateNames(), ['C', 'A', 'B', 'D']);
    assert.equal((await createCrate('E')).position, 4);
    assert.equal((await device.request('PUT', '/api/crates/order', {})).status, 400);
    assert.equal((await device.request('PUT', '/api/crates/order', { crateIds: ['1'] })).status, 400);
  });

  it('stores a product in several crates', async () => {
    const [one, two] = [await createCrate('1'), await createCrate('2')];
    const pasta = await createProduct('Pâtes');
    const rice = await createProduct('Riz');
    const path = `/api/crates/${two.id}/products`;
    assert.equal((await device.request('PUT', path, { add: [pasta.id, rice.id, 999] })).status, 204);
    assert.equal((await device.request('PUT', path, { add: [pasta.id] })).status, 204);
    assert.equal((await device.request('PUT', `/api/crates/${one.id}/products`, { add: [pasta.id] })).status, 204);
    assert.deepEqual(await contents(), { Pâtes: [one.id, two.id], Riz: [two.id] });

    assert.equal((await device.request('PUT', path, { remove: [pasta.id] })).status, 204);
    assert.deepEqual(await contents(), { Pâtes: [one.id], Riz: [two.id] });

    assert.equal((await device.request('PUT', '/api/crates/999/products', { add: [rice.id] })).status, 404);
    assert.equal((await device.request('PUT', path, { add: 'Riz' })).status, 400);
  });

  it('deletes a crate but never its products', async () => {
    const [one, two] = [await createCrate('1'), await createCrate('2')];
    await createProduct('Pâtes', [one.id, two.id]);
    await createProduct('Riz', [one.id]);
    assert.equal((await device.request('DELETE', `/api/crates/${one.id}`)).status, 204);
    assert.equal((await device.request('DELETE', `/api/crates/${one.id}`)).status, 404);
    assert.deepEqual(await contents(), { Pâtes: [two.id], Riz: [] });
  });

  it('changes the crates from the product, and keeps them when they are not sent', async () => {
    const [one, two] = [await createCrate('1'), await createCrate('2')];
    const pasta = await createProduct('Pâtes', [one.id]);
    assert.deepEqual(pasta.crateIds, [one.id]);
    const path = `/api/products/${pasta.id}`;
    assert.equal((await device.request('PUT', path, productBody('Spaghetti'))).status, 200);
    assert.deepEqual(await contents(), { Spaghetti: [one.id] });
    await device.request('PUT', path, { ...productBody('Spaghetti'), crateIds: [two.id, two.id] });
    assert.deepEqual(await contents(), { Spaghetti: [two.id] });
    await device.request('PUT', path, { ...productBody('Spaghetti'), crateIds: [] });
    assert.deepEqual(await contents(), { Spaghetti: [] });
    assert.equal((await device.request('PUT', path, { ...productBody('X'), crateIds: [999] })).status, 400);

    // Moving a product between crates is not a change of its history.
    const history = await device.request('GET', `${path}/history`);
    assert.deepEqual(
      (history.body as ProductHistoryResponse).events.map((event) => event.kind),
      ['edited', 'created'],
    );
  });

  it('deletes a product stored in a crate', async () => {
    const crate = await createCrate('1');
    const pasta = await createProduct('Pâtes', [crate.id]);
    assert.equal((await device.request('DELETE', `/api/products/${pasta.id}`)).status, 204);
    assert.deepEqual(db.prepare('SELECT * FROM product_crates').all(), []);
  });
});
