// Types shared between the server and the client.

// GET /api/health. `version` is the app's version, shown in the footer.
export type HealthResponse = {
  ok: true;
  version: string;
};

export type ErrorResponse = {
  error: string;
};

export type User = {
  id: number;
  name: string;
  isAdmin: boolean;
  createdAt: string;
};

// GET /api/session: who is logged in on this device, and whether the first
// account still has to be created.
export type SessionResponse = {
  user: User | null;
  setupRequired: boolean;
};

export type UserResponse = {
  user: User;
};

export type UsersResponse = {
  users: User[];
};

// POST /api/setup and POST /api/login.
export type CredentialsRequest = {
  name: string;
  password: string;
};

// POST /api/users.
export type CreateUserRequest = {
  name: string;
  password: string;
  isAdmin?: boolean;
};

// PUT /api/users/:id.
export type ResetPasswordRequest = {
  password: string;
};

// PUT /api/me/password.
export type ChangePasswordRequest = {
  currentPassword: string;
  newPassword: string;
};

export type Category = {
  id: number;
  name: string;
  position: number;
};

export type CategoryResponse = {
  category: Category;
};

export type CategoriesResponse = {
  categories: Category[];
};

// POST /api/categories and PUT /api/categories/:id.
export type CategoryRequest = {
  name: string;
};

// A crate products are stored in at home. The position is its order when
// counting what is left.
export type Crate = {
  id: number;
  name: string;
  position: number;
};

export type CrateResponse = {
  crate: Crate;
};

// GET /api/crates and PUT /api/crates/order.
export type CratesResponse = {
  crates: Crate[];
};

// POST /api/crates and PUT /api/crates/:id.
export type CrateRequest = {
  name: string;
};

// PUT /api/crates/order: every crate, in its new order.
export type CrateOrderRequest = {
  crateIds: number[];
};

// PUT /api/crates/:id/products: the products put in the crate and those taken
// out of it.
export type CrateProductsRequest = {
  add: number[];
  remove: number[];
};

// What is left of a product in a crate, or outside any crate (null).
export type InventoryCount = {
  productId: number;
  crateId: number | null;
  quantity: number;
};

// The count of what is left at home before shopping. The stock only changes
// when it is applied; it stays open to corrections until a purchase is validated.
export type Inventory = {
  id: number;
  startedAt: string;
  // When the counts last became the stock, null before the first time.
  appliedAt: string | null;
  // Whether some counts changed since.
  pending: boolean;
  counts: InventoryCount[];
  // The crates marked as done; null stands for the products in no crate.
  doneCrateIds: (number | null)[];
  // The crates with products that are not done yet, in counting order.
  missingCrateIds: (number | null)[];
};

// GET /api/inventory, and the answer of every inventory request. The checked
// products must be validated or unchecked before a new inventory.
export type InventoryResponse = {
  inventory: Inventory | null;
  checkedProductCount: number;
};

// POST /api/inventory: the open inventory it replaces, or null.
export type StartInventoryRequest = {
  replaces: number | null;
};

// Taps on a product in a crate: back to 0 first with reset, then +1 per tap.
export type InventoryChange = {
  productId: number;
  crateId: number | null;
  reset: boolean;
  taps: number;
};

// POST /api/inventory/counts. Sent again with the same batchId, it counts once.
export type InventoryCountsRequest = {
  inventoryId: number;
  batchId: string;
  changes: InventoryChange[];
};

// POST /api/inventory/done-crates.
export type DoneCrateRequest = {
  inventoryId: number;
  crateId: number | null;
};

// POST /api/inventory/apply.
export type ApplyInventoryRequest = {
  inventoryId: number;
};

// A product's page on an online shop. The label tells references apart
// ('Barilla 500 g'); it may be empty when the product has a single one.
export type ShopLink = {
  label: string;
  url: string;
};

export type Product = {
  id: number;
  name: string;
  categoryId: number | null;
  unit: string;
  quantity: number;
  // How many to have after the shopping: below it, the product is bought.
  wantedQuantity: number;
  // The product's pages on an online shop (La Fourche, a drive…), opened from
  // the shopping list to add it to the cart: one per brand or size bought.
  shopLinks: ShopLink[];
  // The crates the product is stored in.
  crateIds: number[];
  // The name of the last person who changed the product, null when their
  // account was deleted.
  updatedByName: string | null;
  updatedAt: string;
};

export type ProductResponse = {
  product: Product;
};

export type ProductsResponse = {
  products: Product[];
};

// POST /api/products and PUT /api/products/:id.
export type ProductRequest = {
  name: string;
  categoryId: number | null;
  unit: string;
  quantity: number;
  wantedQuantity: number;
  // Left out, a new product has no link and an edited one keeps its links.
  shopLinks?: ShopLink[];
  // Left out, a new product is in no crate and an edited one stays where it is.
  crateIds?: number[];
};

// PUT /api/products/:id. Without quantity, the stock is left as it is, so that
// editing a product does not undo a + or − made meanwhile on another device.
export type UpdateProductRequest = Omit<ProductRequest, 'quantity'> & {
  quantity?: number;
};

// POST /api/products/:id/adjust.
export type AdjustmentRequest = {
  delta: number;
};

// A product of the shopping list, with the quantity to buy. boughtQuantity is
// the quantity checked as bought, shared by the whole family until the
// purchases are validated, or null when the product is not checked.
export type ShoppingListItem = {
  product: Product;
  quantityToBuy: number;
  boughtQuantity: number | null;
};

// An item added by hand to the shopping list, outside the tracked stock.
export type ExtraItem = {
  id: number;
  name: string;
  checked: boolean;
};

// GET /api/shopping-list and POST /api/shopping-list/purchases.
export type ShoppingListResponse = {
  items: ShoppingListItem[];
  extraItems: ExtraItem[];
};

export type Purchase = {
  productId: number;
  quantity: number;
};

// PUT /api/shopping-list/checks/:productId: checks a product as bought, or
// changes its bought quantity.
export type ProductCheckRequest = {
  quantity: number;
};

// POST /api/shopping-list/purchases: the bought quantities are added to the
// stock and the bought extra items leave the list.
export type PurchasesRequest = {
  purchases: Purchase[];
  extraItemIds: number[];
};

// POST /api/extra-items.
export type CreateExtraItemRequest = {
  name: string;
};

export type ExtraItemResponse = {
  extraItem: ExtraItem;
};

// What happened to a product in one event of its history.
export type ProductEventKind = 'created' | 'adjusted' | 'counted' | 'purchased' | 'edited' | 'deleted';

// A field of a product's form, as recorded in its history. The category is
// recorded by name, so that renaming or deleting it later does not rewrite the
// past. The minimum and the target are those of events before version 2.0.0.
export type ProductField = 'name' | 'categoryName' | 'unit' | 'wantedQuantity' | 'minQuantity' | 'targetQuantity';

// A field's value before and after the event: null when the field had no
// value (no category, no target), or before a product was created and after it
// was deleted.
export type ProductChange = {
  field: ProductField;
  before: string | number | null;
  after: string | number | null;
};

// One change of a product. Names are those at the time of the event. The
// quantities are null when the quantity did not change.
export type ProductEvent = {
  id: number;
  productId: number;
  productName: string;
  userName: string;
  kind: ProductEventKind;
  quantityBefore: number | null;
  quantityAfter: number | null;
  changes: ProductChange[];
  createdAt: string;
};

// GET /api/products/frequent: the products the family adjusts most, most
// adjusted first.
export type FrequentProductsResponse = {
  productIds: number[];
};

// GET /api/products/:id/history: the most recent events first. `hasMore`
// tells whether older events can be loaded with ?before=<id of the last event>.
export type ProductHistoryResponse = {
  events: ProductEvent[];
  hasMore: boolean;
};
