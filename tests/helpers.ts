// Helpers shared by the API tests.

import type { DatabaseSync } from 'node:sqlite';
import type { Server } from 'node:http';
import { createApp } from '../server/server.ts';

// The app, taking the tests (on this computer) for Home Assistant's Supervisor.
export function createTestApp(db: DatabaseSync): Server {
  return createApp({ db, publicDir: '/nonexistent', proxyAddress: '127.0.0.1' });
}

// A browser used by a member of the family logged in to Home Assistant, or by
// someone it does not know (null).
export class Device {
  readonly baseUrl: string;
  readonly userName: string | null;

  constructor(baseUrl: string, userName: string | null) {
    this.baseUrl = baseUrl;
    this.userName = userName;
  }

  async request(method: string, path: string, body?: unknown): Promise<{ status: number; body: unknown }> {
    const headers: Record<string, string> = {};
    if (this.userName !== null) {
      headers['X-Remote-User-Display-Name'] = Buffer.from(this.userName, 'utf8').toString('latin1');
    }
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text === '' ? undefined : (JSON.parse(text) as unknown) };
  }
}
