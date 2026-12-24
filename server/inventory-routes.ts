import type { DatabaseSync } from 'node:sqlite';
import { INVENTORY_CHANGES_MAX } from '../shared/inventory.ts';
import { QUANTITY_MAX } from '../shared/products.ts';
import type { Inventory, InventoryChange, InventoryResponse } from '../shared/types.ts';
import { crateExists } from './crates.ts';
import { transaction } from './database.ts';
import { HttpError, isId, readObject, readText } from './http.ts';
import {
  applyInventory,
  changeCounts,
  findOpenInventory,
  markCrateDone,
  startInventory,
} from './inventory.ts';
import { created, currentUser, ok } from './router.ts';
import type { Route } from './router.ts';
import { listProductChecks } from './shopping-checks.ts';

const BATCH_ID_MAX_LENGTH = 50;

function inventoryResponse(db: DatabaseSync): InventoryResponse {
  return { inventory: findOpenInventory(db), checkedProductCount: listProductChecks(db).size };
}

function readCrateId(body: Record<string, unknown>): number | null {
  const crateId = body['crateId'];
  if (crateId !== null && !isId(crateId)) {
    throw new HttpError(400, 'Missing or invalid field: crateId');
  }
  return crateId;
}

// The open inventory, which must be the one the device shows: another device
// may have closed it or started a new one, and old taps must not count there.
function readInventory(db: DatabaseSync, body: Record<string, unknown>): Inventory {
  const id = body['inventoryId'];
  if (!isId(id)) {
    throw new HttpError(400, 'Missing or invalid field: inventoryId');
  }
  const inventory = findOpenInventory(db);
  if (inventory?.id !== id) {
    throw new HttpError(409, 'This inventory is closed');
  }
  return inventory;
}

function readChanges(body: Record<string, unknown>): InventoryChange[] {
  const changes = body['changes'];
  if (!Array.isArray(changes) || changes.length > INVENTORY_CHANGES_MAX) {
    throw new HttpError(400, 'Missing or invalid field: changes');
  }
  return changes.map((value: unknown) => {
    const change = readObject(value);
    const { productId, reset, taps } = change;
    if (
      !isId(productId) ||
      typeof reset !== 'boolean' ||
      typeof taps !== 'number' ||
      !Number.isSafeInteger(taps) ||
      taps < 0 ||
      taps > QUANTITY_MAX
    ) {
      throw new HttpError(400, 'Missing or invalid field: changes');
    }
    return { productId, crateId: readCrateId(change), reset, taps };
  });
}

export const inventoryRoutes: readonly Route[] = [
  {
    method: 'GET',
    path: '/api/inventory',
    handler: ({ db }) => ok(inventoryResponse(db)),
  },
  {
    // Starts an inventory at 0. `replaces` is the open one the device shows, or
    // null: two people starting at the same time must not erase each other.
    // Purchases checked but not validated would be bought twice, or added on
    // top of a count that already includes them: they come first.
    method: 'POST',
    path: '/api/inventory',
    handler: ({ db, body }) => {
      const replaces = readObject(body)['replaces'];
      if (replaces !== null && !isId(replaces)) {
        throw new HttpError(400, 'Missing or invalid field: replaces');
      }
      if ((findOpenInventory(db)?.id ?? null) !== replaces) {
        throw new HttpError(409, 'Another inventory is open');
      }
      if (listProductChecks(db).size > 0) {
        throw new HttpError(409, 'Validate or uncheck the purchases first');
      }
      transaction(db, () => startInventory(db));
      return created(inventoryResponse(db));
    },
  },
  {
    method: 'POST',
    path: '/api/inventory/counts',
    handler: ({ db, body: rawBody }) => {
      const body = readObject(rawBody);
      const batchId = readText(body, 'batchId', BATCH_ID_MAX_LENGTH);
      const changes = readChanges(body);
      const { id } = readInventory(db, body);
      transaction(db, () => changeCounts(db, id, batchId, changes));
      return ok(inventoryResponse(db));
    },
  },
  {
    method: 'POST',
    path: '/api/inventory/done-crates',
    handler: ({ db, body: rawBody }) => {
      const body = readObject(rawBody);
      const crateId = readCrateId(body);
      const { id } = readInventory(db, body);
      if (crateId !== null && !crateExists(db, crateId)) {
        throw new HttpError(404, 'Crate not found');
      }
      markCrateDone(db, id, crateId);
      return ok(inventoryResponse(db));
    },
  },
  {
    method: 'POST',
    path: '/api/inventory/apply',
    handler: (context) => {
      const inventory = readInventory(context.db, readObject(context.body));
      const user = currentUser(context);
      transaction(context.db, () => applyInventory(context.db, inventory, user));
      return ok(inventoryResponse(context.db));
    },
  },
];
