import { isProductEvent } from '../shared/product-history.ts';
import type {
  Category,
  Crate,
  CrateProductsRequest,
  ChangePasswordRequest,
  CreateUserRequest,
  CredentialsRequest,
  ApplyInventoryRequest,
  DoneCrateRequest,
  ErrorResponse,
  ExtraItem,
  HealthResponse,
  Inventory,
  InventoryCount,
  InventoryCountsRequest,
  InventoryResponse,
  Product,
  ProductHistoryResponse,
  ProductRequest,
  PurchasesRequest,
  ResetPasswordRequest,
  SessionResponse,
  ShopLink,
  ShoppingListResponse,
  StartInventoryRequest,
  UpdateProductRequest,
  User,
} from '../shared/types.ts';

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Called when the server answers 401: the session has expired or was revoked.
let onUnauthorized: () => void = () => {};

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

// Paths are relative to the page (api/..., without a leading slash): behind Home
// Assistant's ingress the app is served under a prefix.
async function request(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const init: RequestInit = { method, headers: {}, signal: signal ?? null };
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }

  const response = await fetch(path, init);
  const data: unknown = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (!response.ok) {
    // A failed login is not an expired session.
    if (response.status === 401 && path !== 'api/login') {
      onUnauthorized();
    }
    throw new ApiError(response.status, isErrorResponse(data) ? data.error : response.statusText);
  }
  return data;
}

// The French message to show for a failed request. `messages` gives the
// message for the statuses the screen expects.
export function errorMessage(error: unknown, messages: Record<number, string> = {}): string {
  if (error instanceof ApiError) {
    return messages[error.status] ?? 'Une erreur est survenue. Réessayez.';
  }
  return 'Impossible de joindre le serveur.';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isErrorResponse(value: unknown): value is ErrorResponse {
  return isRecord(value) && typeof value['error'] === 'string';
}

function isHealthResponse(value: unknown): value is HealthResponse {
  return isRecord(value) && value['ok'] === true && typeof value['version'] === 'string';
}

function isUser(value: unknown): value is User {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    typeof value['isAdmin'] === 'boolean' &&
    typeof value['createdAt'] === 'string'
  );
}

function readUser(data: unknown): User {
  if (!isRecord(data) || !isUser(data['user'])) {
    throw new Error('Unexpected user response');
  }
  return data['user'];
}

export async function getHealth(): Promise<HealthResponse> {
  const data = await request('GET', 'api/health');
  if (!isHealthResponse(data)) {
    throw new Error('Unexpected health response');
  }
  return data;
}

export async function getSession(): Promise<SessionResponse> {
  const data = await request('GET', 'api/session');
  if (
    !isRecord(data) ||
    typeof data['setupRequired'] !== 'boolean' ||
    (data['user'] !== null && !isUser(data['user']))
  ) {
    throw new Error('Unexpected session response');
  }
  return { user: data['user'], setupRequired: data['setupRequired'] };
}

export async function setUp(credentials: CredentialsRequest): Promise<User> {
  return readUser(await request('POST', 'api/setup', credentials));
}

export async function logIn(credentials: CredentialsRequest): Promise<User> {
  return readUser(await request('POST', 'api/login', credentials));
}

export async function logOut(): Promise<void> {
  await request('POST', 'api/logout');
}

export async function changePassword(change: ChangePasswordRequest): Promise<void> {
  await request('PUT', 'api/me/password', change);
}

export async function listUsers(): Promise<User[]> {
  const data = await request('GET', 'api/users');
  if (!isRecord(data) || !Array.isArray(data['users']) || !data['users'].every(isUser)) {
    throw new Error('Unexpected users response');
  }
  return data['users'];
}

export async function createUser(user: CreateUserRequest): Promise<User> {
  return readUser(await request('POST', 'api/users', user));
}

export async function resetPassword(id: number, reset: ResetPasswordRequest): Promise<void> {
  await request('PUT', `api/users/${id}`, reset);
}

export async function deleteUser(id: number): Promise<void> {
  await request('DELETE', `api/users/${id}`);
}

function isNumberOrNull(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

function isCategory(value: unknown): value is Category {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    typeof value['position'] === 'number'
  );
}

function isShopLink(value: unknown): value is ShopLink {
  return isRecord(value) && typeof value['label'] === 'string' && typeof value['url'] === 'string';
}

function isProduct(value: unknown): value is Product {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    isNumberOrNull(value['categoryId']) &&
    typeof value['unit'] === 'string' &&
    typeof value['quantity'] === 'number' &&
    typeof value['wantedQuantity'] === 'number' &&
    Array.isArray(value['shopLinks']) &&
    value['shopLinks'].every(isShopLink) &&
    Array.isArray(value['crateIds']) &&
    value['crateIds'].every((id) => typeof id === 'number') &&
    (value['updatedByName'] === null || typeof value['updatedByName'] === 'string') &&
    typeof value['updatedAt'] === 'string'
  );
}

function readProduct(data: unknown): Product {
  if (!isRecord(data) || !isProduct(data['product'])) {
    throw new Error('Unexpected product response');
  }
  return data['product'];
}

export async function listCategories(): Promise<Category[]> {
  const data = await request('GET', 'api/categories');
  if (!isRecord(data) || !Array.isArray(data['categories']) || !data['categories'].every(isCategory)) {
    throw new Error('Unexpected categories response');
  }
  return data['categories'];
}

export async function createCategory(name: string): Promise<Category> {
  const data = await request('POST', 'api/categories', { name });
  if (!isRecord(data) || !isCategory(data['category'])) {
    throw new Error('Unexpected category response');
  }
  return data['category'];
}

export async function renameCategory(id: number, name: string): Promise<Category> {
  const data = await request('PUT', `api/categories/${id}`, { name });
  if (!isRecord(data) || !isCategory(data['category'])) {
    throw new Error('Unexpected category response');
  }
  return data['category'];
}

function isCrate(value: unknown): value is Crate {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    typeof value['position'] === 'number'
  );
}

function readCrate(data: unknown): Crate {
  if (!isRecord(data) || !isCrate(data['crate'])) {
    throw new Error('Unexpected crate response');
  }
  return data['crate'];
}

function readCrates(data: unknown): Crate[] {
  if (!isRecord(data) || !Array.isArray(data['crates']) || !data['crates'].every(isCrate)) {
    throw new Error('Unexpected crates response');
  }
  return data['crates'];
}

export async function listCrates(): Promise<Crate[]> {
  return readCrates(await request('GET', 'api/crates'));
}

export async function createCrate(name: string): Promise<Crate> {
  return readCrate(await request('POST', 'api/crates', { name }));
}

export async function renameCrate(id: number, name: string): Promise<Crate> {
  return readCrate(await request('PUT', `api/crates/${id}`, { name }));
}

export async function deleteCrate(id: number): Promise<void> {
  await request('DELETE', `api/crates/${id}`);
}

export async function reorderCrates(crateIds: number[]): Promise<Crate[]> {
  return readCrates(await request('PUT', 'api/crates/order', { crateIds }));
}

export async function changeCrateProducts(id: number, change: CrateProductsRequest): Promise<void> {
  await request('PUT', `api/crates/${id}/products`, change);
}

function isInventoryCount(value: unknown): value is InventoryCount {
  return (
    isRecord(value) &&
    typeof value['productId'] === 'number' &&
    isNumberOrNull(value['crateId']) &&
    typeof value['quantity'] === 'number'
  );
}

function isInventory(value: unknown): value is Inventory {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['startedAt'] === 'string' &&
    (value['appliedAt'] === null || typeof value['appliedAt'] === 'string') &&
    typeof value['pending'] === 'boolean' &&
    Array.isArray(value['counts']) &&
    value['counts'].every(isInventoryCount) &&
    Array.isArray(value['doneCrateIds']) &&
    value['doneCrateIds'].every(isNumberOrNull) &&
    Array.isArray(value['missingCrateIds']) &&
    value['missingCrateIds'].every(isNumberOrNull)
  );
}

function readInventory(data: unknown): InventoryResponse {
  if (
    !isRecord(data) ||
    (data['inventory'] !== null && !isInventory(data['inventory'])) ||
    typeof data['checkedProductCount'] !== 'number'
  ) {
    throw new Error('Unexpected inventory response');
  }
  return { inventory: data['inventory'], checkedProductCount: data['checkedProductCount'] };
}

export async function getInventory(): Promise<InventoryResponse> {
  return readInventory(await request('GET', 'api/inventory'));
}

export async function startInventory(body: StartInventoryRequest): Promise<InventoryResponse> {
  return readInventory(await request('POST', 'api/inventory', body));
}

// Gives up after 10 seconds: on a weak Wi-Fi, a new attempt goes through sooner
// than one left hanging, and the server counts a batch once.
export async function sendInventoryCounts(body: InventoryCountsRequest): Promise<InventoryResponse> {
  return readInventory(await request('POST', 'api/inventory/counts', body, AbortSignal.timeout(10_000)));
}

export async function markCrateDone(body: DoneCrateRequest): Promise<InventoryResponse> {
  return readInventory(await request('POST', 'api/inventory/done-crates', body));
}

export async function applyInventory(body: ApplyInventoryRequest): Promise<InventoryResponse> {
  return readInventory(await request('POST', 'api/inventory/apply', body));
}

export async function listProducts(): Promise<Product[]> {
  const data = await request('GET', 'api/products');
  if (!isRecord(data) || !Array.isArray(data['products']) || !data['products'].every(isProduct)) {
    throw new Error('Unexpected products response');
  }
  return data['products'];
}

export async function createProduct(product: ProductRequest): Promise<Product> {
  return readProduct(await request('POST', 'api/products', product));
}

export async function updateProduct(id: number, product: UpdateProductRequest): Promise<Product> {
  return readProduct(await request('PUT', `api/products/${id}`, product));
}

export async function deleteProduct(id: number): Promise<void> {
  await request('DELETE', `api/products/${id}`);
}

export async function adjustProduct(id: number, delta: number): Promise<Product> {
  return readProduct(await request('POST', `api/products/${id}/adjust`, { delta }));
}

// The ids of the products the family adjusts most, most adjusted first.
export async function listFrequentProductIds(): Promise<number[]> {
  const data = await request('GET', 'api/products/frequent');
  if (
    !isRecord(data) ||
    !Array.isArray(data['productIds']) ||
    !data['productIds'].every((id): id is number => typeof id === 'number')
  ) {
    throw new Error('Unexpected frequent products response');
  }
  return data['productIds'];
}

// The most recent events of a product, or those older than the event `before`.
export async function getProductHistory(id: number, before: number | null = null): Promise<ProductHistoryResponse> {
  const query = before === null ? '' : `?before=${before}`;
  const data = await request('GET', `api/products/${id}/history${query}`);
  if (
    !isRecord(data) ||
    !Array.isArray(data['events']) ||
    !data['events'].every(isProductEvent) ||
    typeof data['hasMore'] !== 'boolean'
  ) {
    throw new Error('Unexpected product history response');
  }
  return { events: data['events'], hasMore: data['hasMore'] };
}

function isExtraItem(value: unknown): value is ExtraItem {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    typeof value['name'] === 'string' &&
    typeof value['checked'] === 'boolean'
  );
}

function readShoppingList(data: unknown): ShoppingListResponse {
  if (
    !isRecord(data) ||
    !Array.isArray(data['items']) ||
    !data['items'].every(
      (item: unknown) =>
        isRecord(item) &&
        isProduct(item['product']) &&
        typeof item['quantityToBuy'] === 'number' &&
        isNumberOrNull(item['boughtQuantity']),
    ) ||
    !Array.isArray(data['extraItems']) ||
    !data['extraItems'].every(isExtraItem)
  ) {
    throw new Error('Unexpected shopping list response');
  }
  return { items: data['items'], extraItems: data['extraItems'] };
}

export async function getShoppingList(): Promise<ShoppingListResponse> {
  return readShoppingList(await request('GET', 'api/shopping-list'));
}

export async function validatePurchases(purchases: PurchasesRequest): Promise<ShoppingListResponse> {
  return readShoppingList(await request('POST', 'api/shopping-list/purchases', purchases));
}

// Checks a product as bought, or changes its bought quantity.
export async function checkProduct(productId: number, quantity: number): Promise<void> {
  await request('PUT', `api/shopping-list/checks/${productId}`, { quantity });
}

export async function uncheckProduct(productId: number): Promise<void> {
  await request('DELETE', `api/shopping-list/checks/${productId}`);
}

export async function setExtraItemChecked(id: number, checked: boolean): Promise<void> {
  await request(checked ? 'PUT' : 'DELETE', `api/extra-items/${id}/check`);
}

export async function createExtraItem(name: string): Promise<ExtraItem> {
  const data = await request('POST', 'api/extra-items', { name });
  if (!isRecord(data) || !isExtraItem(data['extraItem'])) {
    throw new Error('Unexpected extra item response');
  }
  return data['extraItem'];
}

export async function deleteExtraItem(id: number): Promise<void> {
  await request('DELETE', `api/extra-items/${id}`);
}
