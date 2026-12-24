import type { DatabaseSync } from 'node:sqlite';
import { applyChange, countedQuantity, crateIdsToCount } from '../shared/inventory.ts';
import type { Inventory, InventoryChange, InventoryCount, User } from '../shared/types.ts';
import { crateExists, listCrates } from './crates.ts';
import { findProductSnapshot, recordProductEvent } from './product-history.ts';
import { listProducts, updateQuantity } from './products.ts';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isIdOrNull(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

function rowToCount(row: unknown): InventoryCount {
  if (
    !isRecord(row) ||
    typeof row['product_id'] !== 'number' ||
    !isIdOrNull(row['crate_id']) ||
    typeof row['quantity'] !== 'number'
  ) {
    throw new Error('Unexpected inventory count row');
  }
  return { productId: row['product_id'], crateId: row['crate_id'], quantity: row['quantity'] };
}

function rowToCrateId(row: unknown): number | null {
  if (!isRecord(row) || !isIdOrNull(row['crate_id'])) {
    throw new Error('Unexpected inventory crate row');
  }
  return row['crate_id'];
}

// The inventory being counted or still open to corrections, or null. There is
// at most one.
export function findOpenInventory(db: DatabaseSync): Inventory | null {
  const row: unknown = db
    .prepare('SELECT id, started_at, applied_at, pending FROM inventories WHERE closed_at IS NULL ORDER BY id DESC')
    .get();
  if (row === undefined) {
    return null;
  }
  if (
    !isRecord(row) ||
    typeof row['id'] !== 'number' ||
    typeof row['started_at'] !== 'string' ||
    (row['applied_at'] !== null && typeof row['applied_at'] !== 'string') ||
    typeof row['pending'] !== 'number'
  ) {
    throw new Error('Unexpected inventory row');
  }
  const id = row['id'];
  const counts = db
    .prepare('SELECT product_id, crate_id, quantity FROM inventory_counts WHERE inventory_id = ? ORDER BY product_id, crate_id')
    .all(id)
    .map(rowToCount);
  const doneCrateIds = db
    .prepare('SELECT crate_id FROM inventory_done_crates WHERE inventory_id = ? ORDER BY crate_id')
    .all(id)
    .map(rowToCrateId);
  return {
    id,
    startedAt: row['started_at'],
    appliedAt: row['applied_at'],
    pending: row['pending'] === 1,
    counts,
    doneCrateIds,
    missingCrateIds: crateIdsToCount(listCrates(db), listProducts(db)).filter((crateId) => !doneCrateIds.includes(crateId)),
  };
}

// Closes the open inventory, if any, and opens a new one with every count at 0.
export function startInventory(db: DatabaseSync, now = new Date()): void {
  db.prepare('UPDATE inventories SET closed_at = ? WHERE closed_at IS NULL').run(now.toISOString());
  db.prepare('INSERT INTO inventories (started_at) VALUES (?)').run(now.toISOString());
}

// Once a purchase is added to the stock, applying the counts again would erase
// it: an inventory applied at least once is then closed.
export function closeAppliedInventory(db: DatabaseSync, now = new Date()): void {
  db.prepare('UPDATE inventories SET closed_at = ? WHERE closed_at IS NULL AND applied_at IS NOT NULL').run(
    now.toISOString(),
  );
}

// Applies the taps sent by a device. A batch received before is skipped: the
// device sends it again when it did not get the answer. Products or crates
// deleted meanwhile are skipped too. Call it in a transaction.
export function changeCounts(
  db: DatabaseSync,
  inventoryId: number,
  batchId: string,
  changes: readonly InventoryChange[],
): void {
  const batch = db
    .prepare('INSERT OR IGNORE INTO inventory_batches (id, inventory_id) VALUES (?, ?)')
    .run(batchId, inventoryId);
  if (batch.changes === 0) {
    return;
  }
  const productExists = db.prepare('SELECT 1 FROM products WHERE id = ?');
  const select = db.prepare(
    'SELECT product_id, crate_id, quantity FROM inventory_counts WHERE inventory_id = ? AND product_id = ? AND crate_id IS ?',
  );
  const remove = db.prepare('DELETE FROM inventory_counts WHERE inventory_id = ? AND product_id = ? AND crate_id IS ?');
  const insert = db.prepare(
    'INSERT INTO inventory_counts (inventory_id, product_id, crate_id, quantity) VALUES (?, ?, ?, ?)',
  );
  for (const change of changes) {
    const { productId, crateId } = change;
    if (productExists.get(productId) === undefined || (crateId !== null && !crateExists(db, crateId))) {
      continue;
    }
    const row: unknown = select.get(inventoryId, productId, crateId);
    const quantity = applyChange(row === undefined ? 0 : rowToCount(row).quantity, change);
    remove.run(inventoryId, productId, crateId);
    insert.run(inventoryId, productId, crateId, quantity);
  }
  db.prepare('UPDATE inventories SET pending = 1 WHERE id = ?').run(inventoryId);
}

export function markCrateDone(db: DatabaseSync, inventoryId: number, crateId: number | null): void {
  db.prepare('INSERT OR IGNORE INTO inventory_done_crates (inventory_id, crate_id) VALUES (?, ?)').run(
    inventoryId,
    crateId,
  );
}

// Makes the counted quantities the stock, for every product: one that was not
// counted has none left. Call it in a transaction.
export function applyInventory(db: DatabaseSync, inventory: Inventory, user: User, now = new Date()): void {
  for (const product of listProducts(db)) {
    const quantity = countedQuantity(inventory.counts, product);
    if (quantity !== product.quantity) {
      const before = findProductSnapshot(db, product.id);
      updateQuantity(db, product.id, quantity, user.name, now);
      recordProductEvent(db, product.id, 'counted', before, findProductSnapshot(db, product.id), user, now);
    }
  }
  db.prepare('UPDATE inventories SET applied_at = ?, pending = 0 WHERE id = ?').run(now.toISOString(), inventory.id);
}
