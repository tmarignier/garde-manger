import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { openDatabase } from '../server/database.ts';
import { SUPERVISOR_ADDRESS, isSameAddress, readHomeAssistantUser } from '../server/home-assistant.ts';
import { createApp } from '../server/server.ts';
import type { AppOptions } from '../server/server.ts';
import type { Product } from '../shared/types.ts';

// A header as Node.js gives it: UTF-8 bytes read as latin1.
function utf8Header(value: string): string {
  return Buffer.from(value, 'utf8').toString('latin1');
}

describe('readHomeAssistantUser', () => {
  it('uses the display name, or the user name without one', () => {
    const headers = { 'x-remote-user-id': 'abc', 'x-remote-user-name': 'lea' };
    assert.deepEqual(readHomeAssistantUser(headers), { name: 'lea' });
    assert.deepEqual(readHomeAssistantUser({ ...headers, 'x-remote-user-display-name': 'Lea D.' }), { name: 'Lea D.' });
    assert.deepEqual(readHomeAssistantUser({ ...headers, 'x-remote-user-display-name': ' ' }), { name: 'lea' });
  });

  it('reads accents', () => {
    assert.deepEqual(readHomeAssistantUser({ 'x-remote-user-display-name': utf8Header('Léa') }), { name: 'Léa' });
    assert.deepEqual(readHomeAssistantUser({ 'x-remote-user-display-name': 'Léa' }), { name: 'Léa' });
  });

  it('knows nobody without a name', () => {
    assert.equal(readHomeAssistantUser({}), null);
    assert.equal(readHomeAssistantUser({ 'x-remote-user-id': 'abc' }), null);
  });
});

describe('isSameAddress', () => {
  it('accepts the address in both of its forms, and no other', () => {
    assert.equal(isSameAddress('172.30.32.2', SUPERVISOR_ADDRESS), true);
    assert.equal(isSameAddress('::ffff:172.30.32.2', SUPERVISOR_ADDRESS), true);
    assert.equal(isSameAddress('172.30.32.20', SUPERVISOR_ADDRESS), false);
    assert.equal(isSameAddress('127.0.0.1', SUPERVISOR_ADDRESS), false);
    assert.equal(isSameAddress(undefined, SUPERVISOR_ADDRESS), false);
  });
});

describe('access to the API', () => {
  let db: DatabaseSync;
  let server: Server | undefined;

  beforeEach(() => {
    db = openDatabase(':memory:');
  });

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) => (server === undefined ? resolve() : server.close(() => resolve())));
    db.close();
  });

  async function start(options: Partial<AppOptions>): Promise<string> {
    server = createApp({ db, publicDir: '/nonexistent', ...options });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  const lea = { 'X-Remote-User-Id': 'abc', 'X-Remote-User-Name': 'lea' };

  it('ignores the user headers of a request that does not come from the Supervisor', async () => {
    const baseUrl = await start({});
    assert.equal((await fetch(`${baseUrl}/api/products`, { headers: lea })).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200);
  });

  it('refuses a request without a user, but not an unknown route', async () => {
    const baseUrl = await start({ proxyAddress: '127.0.0.1' });
    assert.equal((await fetch(`${baseUrl}/api/products`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/products`, { headers: lea })).status, 200);
    // Unknown routes stay 404 so the API does not hide mistakes behind a 401.
    assert.equal((await fetch(`${baseUrl}/api/unknown`)).status, 404);
  });

  it('uses the default user in development, unless a header names one', async () => {
    const baseUrl = await start({ proxyAddress: '127.0.0.1', defaultUser: { name: 'Dev' } });
    const names: (string | null)[] = [];
    for (const headers of [{}, lea]) {
      const response = await fetch(`${baseUrl}/api/products`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Pâtes', categoryId: null, unit: '', quantity: 1, wantedQuantity: 2 }),
      });
      assert.equal(response.status, 201);
      names.push(((await response.json()) as { product: Product }).product.updatedByName);
    }
    assert.deepEqual(names, ['Dev', 'lea']);
  });
});
