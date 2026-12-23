import type { DatabaseSync } from 'node:sqlite';
import { CRATE_NAME_MAX_LENGTH } from '../shared/products.ts';
import type { CrateProductsRequest, CrateResponse, CratesResponse } from '../shared/types.ts';
import {
  changeCrateProducts,
  crateExists,
  crateNameExists,
  deleteCrate,
  insertCrate,
  listCrates,
  renameCrate,
  reorderCrates,
} from './crates.ts';
import { transaction } from './database.ts';
import { HttpError, readId, readIds, readObject, readText } from './http.ts';
import { created, noContent, ok } from './router.ts';
import type { Route } from './router.ts';

function readName(db: DatabaseSync, body: unknown, exceptId: number | null = null): string {
  const name = readText(readObject(body), 'name', CRATE_NAME_MAX_LENGTH);
  if (crateNameExists(db, name, exceptId)) {
    throw new HttpError(409, 'Crate already exists');
  }
  return name;
}

function readCrateId(params: Record<string, string>): number {
  return readId(params, 'Crate not found');
}

function readCrateProducts(rawBody: unknown): CrateProductsRequest {
  const body = readObject(rawBody);
  return { add: readIds(body, 'add') ?? [], remove: readIds(body, 'remove') ?? [] };
}

export const crateRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/api/crates',
    handler: ({ db }) => {
      const body: CratesResponse = { crates: listCrates(db) };
      return ok(body);
    },
  },
  {
    method: 'POST',
    path: '/api/crates',
    handler: ({ db, body }) => {
      const response: CrateResponse = { crate: insertCrate(db, readName(db, body)) };
      return created(response);
    },
  },
  {
    // Before /api/crates/:id, which would match it too.
    method: 'PUT',
    path: '/api/crates/order',
    handler: ({ db, body }) => {
      const ids = readIds(readObject(body), 'crateIds');
      if (ids === undefined) {
        throw new HttpError(400, 'Missing or invalid field: crateIds');
      }
      transaction(db, () => reorderCrates(db, ids));
      const response: CratesResponse = { crates: listCrates(db) };
      return ok(response);
    },
  },
  {
    method: 'PUT',
    path: '/api/crates/:id',
    handler: ({ db, params, body }) => {
      const id = readCrateId(params);
      const crate = renameCrate(db, id, readName(db, body, id));
      if (crate === null) {
        throw new HttpError(404, 'Crate not found');
      }
      const response: CrateResponse = { crate };
      return ok(response);
    },
  },
  {
    method: 'DELETE',
    path: '/api/crates/:id',
    handler: ({ db, params }) => {
      if (!deleteCrate(db, readCrateId(params))) {
        throw new HttpError(404, 'Crate not found');
      }
      return noContent();
    },
  },
  {
    // Sends what changes rather than the whole content, so that two people
    // filling the same crate do not undo each other's work.
    method: 'PUT',
    path: '/api/crates/:id/products',
    handler: ({ db, params, body }) => {
      const id = readCrateId(params);
      const { add, remove } = readCrateProducts(body);
      transaction(db, () => {
        if (!crateExists(db, id)) {
          throw new HttpError(404, 'Crate not found');
        }
        changeCrateProducts(db, id, add, remove);
      });
      return noContent();
    },
  },
];
