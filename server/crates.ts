import type { DatabaseSync } from 'node:sqlite';
import { nameKey } from '../shared/accounts.ts';
import type { Crate } from '../shared/types.ts';

function rowToCrate(row: unknown): Crate {
  if (
    typeof row !== 'object' ||
    row === null ||
    !('id' in row) ||
    typeof row.id !== 'number' ||
    !('name' in row) ||
    typeof row.name !== 'string' ||
    !('position' in row) ||
    typeof row.position !== 'number'
  ) {
    throw new Error('Unexpected crate row');
  }
  return { id: row.id, name: row.name, position: row.position };
}

export function listCrates(db: DatabaseSync): Crate[] {
  return db.prepare('SELECT id, name, position FROM crates ORDER BY position, id').all().map(rowToCrate);
}

export function crateExists(db: DatabaseSync, id: number): boolean {
  return db.prepare('SELECT 1 FROM crates WHERE id = ?').get(id) !== undefined;
}

// A crate being renamed may keep its own name with another case.
export function crateNameExists(db: DatabaseSync, name: string, exceptId: number | null = null): boolean {
  return (
    db.prepare('SELECT 1 FROM crates WHERE name_key = ? AND id IS NOT ?').get(nameKey(name), exceptId) !== undefined
  );
}

// New crates go to the end of the list.
export function insertCrate(db: DatabaseSync, name: string): Crate {
  const row: unknown = db
    .prepare(
      `INSERT INTO crates (name, name_key, position)
       VALUES (?, ?, (SELECT coalesce(max(position), -1) + 1 FROM crates))
       RETURNING id, name, position`,
    )
    .get(name, nameKey(name));
  return rowToCrate(row);
}

// Returns null when the crate does not exist.
export function renameCrate(db: DatabaseSync, id: number, name: string): Crate | null {
  const row: unknown = db
    .prepare('UPDATE crates SET name = ?, name_key = ? WHERE id = ? RETURNING id, name, position')
    .get(name, nameKey(name), id);
  return row === undefined ? null : rowToCrate(row);
}

// The products of a deleted crate stay in the stock, only their link to the
// crate goes (ON DELETE CASCADE).
export function deleteCrate(db: DatabaseSync, id: number): boolean {
  return db.prepare('DELETE FROM crates WHERE id = ?').run(id).changes > 0;
}

// Puts the crates in the given order. A crate added meanwhile on another
// device, missing from `ids`, goes after them. Call it in a transaction.
export function reorderCrates(db: DatabaseSync, ids: readonly number[]): void {
  const missing = listCrates(db)
    .map((crate) => crate.id)
    .filter((id) => !ids.includes(id));
  const update = db.prepare('UPDATE crates SET position = ? WHERE id = ?');
  [...ids, ...missing].forEach((id, position) => update.run(position, id));
}

// Adds products to a crate and removes others from it. Products already as
// asked, or deleted meanwhile, are skipped. Call it in a transaction.
export function changeCrateProducts(
  db: DatabaseSync,
  crateId: number,
  add: readonly number[],
  remove: readonly number[],
): void {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO product_crates (product_id, crate_id) SELECT id, ? FROM products WHERE id = ?',
  );
  for (const productId of add) {
    insert.run(crateId, productId);
  }
  const unlink = db.prepare('DELETE FROM product_crates WHERE crate_id = ? AND product_id = ?');
  for (const productId of remove) {
    unlink.run(crateId, productId);
  }
}
