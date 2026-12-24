import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Each migration moves the schema from version N to N + 1. The current version
// is stored in SQLite's user_version pragma. Never edit a released migration:
// append a new one instead.
export const migrations: readonly string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  ) STRICT;

  CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  ) STRICT;

  CREATE INDEX sessions_user_id ON sessions (user_id);

  CREATE TABLE categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    position INTEGER NOT NULL DEFAULT 0
  ) STRICT;

  CREATE TABLE products (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    category_id INTEGER REFERENCES categories (id) ON DELETE SET NULL,
    unit TEXT NOT NULL DEFAULT '',
    quantity REAL NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    min_quantity REAL NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
    target_quantity REAL CHECK (target_quantity IS NULL OR target_quantity >= 0),
    updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  ) STRICT;

  CREATE INDEX products_category_id ON products (category_id);

  CREATE TABLE extra_items (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1))
  ) STRICT;
  `,
  // COLLATE NOCASE only ignores the case of ASCII letters ('Élise' and 'élise'
  // would be two accounts). name_key holds the name lowercased by the
  // application, which handles accents.
  `
  ALTER TABLE users ADD COLUMN name_key TEXT NOT NULL DEFAULT '';
  UPDATE users SET name_key = lower(name);
  CREATE UNIQUE INDEX users_name_key ON users (name_key);
  `,
  // Same as users: 'Épicerie' and 'épicerie' must be one category.
  `
  ALTER TABLE categories ADD COLUMN name_key TEXT NOT NULL DEFAULT '';
  UPDATE categories SET name_key = lower(name);
  CREATE UNIQUE INDEX categories_name_key ON categories (name_key);
  `,
  // Checked items stay on the device until the purchases are validated, so the
  // database does not keep a checked state.
  `
  ALTER TABLE extra_items DROP COLUMN checked;
  `,
  // The history of each product. Events have no foreign key to products, so
  // that a deleted product keeps its history; names are copied so that a
  // deleted account or a renamed category does not rewrite the past.
  `
  CREATE TABLE product_events (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
    user_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('created', 'adjusted', 'purchased', 'edited', 'deleted')),
    quantity_before REAL,
    quantity_after REAL,
    changes TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE INDEX product_events_product_id ON product_events (product_id, id);
  CREATE INDEX product_events_user_id ON product_events (user_id);
  `,
  // Checks are kept by the server until the purchases are validated, so that
  // they survive from the drive order to its delivery and are shared between
  // phones. A checked product keeps its check even when it leaves the list.
  `
  CREATE TABLE shopping_checks (
    product_id INTEGER PRIMARY KEY REFERENCES products (id) ON DELETE CASCADE,
    quantity REAL NOT NULL CHECK (quantity > 0)
  ) STRICT;

  ALTER TABLE extra_items ADD COLUMN checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1));
  `,
  // The product's pages on online shops, to fill the cart from the shopping
  // list: one per reference (brand, size) of the product.
  `
  CREATE TABLE shop_links (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL
  ) STRICT;

  CREATE INDEX shop_links_product_id ON shop_links (product_id, position);
  `,
  // The crates products are stored in at home, to count what is left crate by
  // crate. A product can be in several crates.
  `
  CREATE TABLE crates (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    position INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE product_crates (
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    crate_id INTEGER NOT NULL REFERENCES crates (id) ON DELETE CASCADE,
    PRIMARY KEY (product_id, crate_id)
  ) STRICT, WITHOUT ROWID;

  CREATE INDEX product_crates_crate_id ON product_crates (crate_id);
  `,
  // One wanted quantity replaces the minimum and the target, which are kept but
  // no longer used. An inventory counts what is left, by product and crate (no
  // crate: null); pending says that its counts changed since they were last
  // applied to the stock. The history table is copied to a new one, the only
  // way for SQLite to accept a new kind of event.
  `
  ALTER TABLE products ADD COLUMN wanted_quantity REAL NOT NULL DEFAULT 0 CHECK (wanted_quantity >= 0);
  UPDATE products SET wanted_quantity = coalesce(target_quantity, min_quantity);

  CREATE TABLE inventories (
    id INTEGER PRIMARY KEY,
    started_at TEXT NOT NULL,
    applied_at TEXT,
    closed_at TEXT,
    pending INTEGER NOT NULL DEFAULT 1 CHECK (pending IN (0, 1))
  ) STRICT;

  CREATE TABLE inventory_counts (
    inventory_id INTEGER NOT NULL REFERENCES inventories (id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
    crate_id INTEGER REFERENCES crates (id) ON DELETE CASCADE,
    quantity REAL NOT NULL CHECK (quantity >= 0)
  ) STRICT;

  CREATE UNIQUE INDEX inventory_counts_cell ON inventory_counts (inventory_id, product_id, coalesce(crate_id, 0));
  CREATE INDEX inventory_counts_product_id ON inventory_counts (product_id);
  CREATE INDEX inventory_counts_crate_id ON inventory_counts (crate_id);

  CREATE TABLE inventory_done_crates (
    inventory_id INTEGER NOT NULL REFERENCES inventories (id) ON DELETE CASCADE,
    crate_id INTEGER REFERENCES crates (id) ON DELETE CASCADE
  ) STRICT;

  CREATE UNIQUE INDEX inventory_done_crates_crate ON inventory_done_crates (inventory_id, coalesce(crate_id, 0));
  CREATE INDEX inventory_done_crates_crate_id ON inventory_done_crates (crate_id);

  CREATE TABLE inventory_batches (
    id TEXT PRIMARY KEY,
    inventory_id INTEGER NOT NULL REFERENCES inventories (id) ON DELETE CASCADE
  ) STRICT;

  CREATE TABLE new_product_events (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    user_id INTEGER REFERENCES users (id) ON DELETE SET NULL,
    user_name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('created', 'adjusted', 'counted', 'purchased', 'edited', 'deleted')),
    quantity_before REAL,
    quantity_after REAL,
    changes TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  ) STRICT;

  INSERT INTO new_product_events
    (id, product_id, product_name, user_id, user_name, kind, quantity_before, quantity_after, changes, created_at)
  SELECT id, product_id, product_name, user_id, user_name, kind, quantity_before, quantity_after, changes, created_at
  FROM product_events;

  DROP TABLE product_events;
  ALTER TABLE new_product_events RENAME TO product_events;
  CREATE INDEX product_events_product_id ON product_events (product_id, id);
  CREATE INDEX product_events_user_id ON product_events (user_id);
  `,
  // Home Assistant now says who is using the app: accounts and sessions go away.
  // The names of the people who changed the products are kept.
  `
  ALTER TABLE products ADD COLUMN updated_by_name TEXT;
  UPDATE products SET updated_by_name = (SELECT name FROM users WHERE users.id = products.updated_by);
  ALTER TABLE products DROP COLUMN updated_by;

  DROP INDEX product_events_user_id;
  ALTER TABLE product_events DROP COLUMN user_id;

  DROP TABLE sessions;
  DROP TABLE users;
  `,
];

export function getSchemaVersion(db: DatabaseSync): number {
  const row: unknown = db.prepare('PRAGMA user_version').get();
  if (typeof row === 'object' && row !== null && 'user_version' in row && typeof row.user_version === 'number') {
    return row.user_version;
  }
  throw new Error('Unable to read the schema version');
}

// Applies the migrations that have not run yet, each in its own transaction.
export function migrate(db: DatabaseSync, allMigrations: readonly string[] = migrations): void {
  const currentVersion = getSchemaVersion(db);
  if (currentVersion > allMigrations.length) {
    throw new Error(
      `Database schema version ${currentVersion} is newer than this application (${allMigrations.length})`,
    );
  }

  for (let version = currentVersion; version < allMigrations.length; version++) {
    const sql = allMigrations[version] ?? '';
    db.exec('BEGIN');
    try {
      db.exec(sql);
      // PRAGMA does not accept bound parameters; version is an integer we control.
      db.exec(`PRAGMA user_version = ${version + 1}`);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

// Opens the database file (creating its folder if needed) and brings the schema up to date.
// Use ':memory:' for an in-memory database.
export function openDatabase(path: string): DatabaseSync {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true });
  }
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL');
  }
  migrate(db);
  return db;
}

// Runs the function in a transaction: everything is written, or nothing.
export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
