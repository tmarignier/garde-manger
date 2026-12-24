import { ApiError, applyInventory, getInventory, markCrateDone, sendInventoryCounts, startInventory } from './api.ts';
import { INVENTORY_CHANGES_MAX, applyChanges, mergeChange } from '../shared/inventory.ts';
import type { Inventory, InventoryChange, InventoryCountsRequest, InventoryResponse } from '../shared/types.ts';

// Taps closer than this leave in one request.
const SEND_DELAY_MS = 600;
const RETRY_DELAY_MS = 4000;

// The open inventory as the screen shows it: what the server knows, plus the
// taps still on their way. It outlives the screen, so that taps are sent even
// when the person moves to another screen right after the last one.
let state: InventoryResponse | null = null;
let sending: InventoryCountsRequest | null = null;
let waiting: InventoryChange[] = [];
let timer: number | undefined;
let queue: Promise<void> = Promise.resolve();
let failed = false;
let listener: (event: 'changed' | 'closed') => void = () => {};

// The screen to tell about changes: 'closed' when another device closed the
// inventory, or started a new one, while taps were on their way.
export function onInventoryChange(next: typeof listener): void {
  listener = next;
}

// The state with the taps not sent yet, or null before the first answer.
export function shownInventory(): InventoryResponse | null {
  const inventory = state?.inventory ?? null;
  if (state === null || inventory === null) {
    return state;
  }
  const counts = applyChanges(applyChanges(inventory.counts, sending?.changes ?? []), waiting);
  return { ...state, inventory: { ...inventory, counts } };
}

// Whether the last attempt to send taps failed: they are kept and tried again.
export function sendFailed(): boolean {
  return failed;
}

function hasUnsent(): boolean {
  return sending !== null || waiting.length > 0;
}

export function changeCount(change: InventoryChange): void {
  waiting = mergeChange(waiting, change);
  listener('changed');
  if (!failed) {
    schedule(SEND_DELAY_MS);
  }
}

function schedule(delay: number): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void send(), delay);
}

// crypto.randomUUID only exists on HTTPS pages, and the app is often opened
// over HTTP at home.
function newBatchId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Requests run one after the other, so that an answer never brings back older
// counts than the ones on screen.
function enqueue(run: () => Promise<void>): Promise<void> {
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

function send(): Promise<void> {
  window.clearTimeout(timer);
  return enqueue(sendAll);
}

// Sends the taps waiting. A batch keeps its id until the server answers: sent
// again after a lost answer, it still counts once.
async function sendAll(): Promise<void> {
  while (hasUnsent()) {
    if (sending === null) {
      const inventory = state?.inventory ?? null;
      if (inventory === null) {
        waiting = [];
        return;
      }
      sending = {
        inventoryId: inventory.id,
        batchId: newBatchId(),
        changes: waiting.slice(0, INVENTORY_CHANGES_MAX),
      };
      waiting = waiting.slice(INVENTORY_CHANGES_MAX);
    }
    try {
      const response = await sendInventoryCounts(sending);
      state = response;
      sending = null;
      failed = false;
      listener('changed');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await reloadAfterClose();
        return;
      }
      failed = true;
      listener('changed');
      schedule(RETRY_DELAY_MS);
      return;
    }
  }
}

async function reloadAfterClose(): Promise<void> {
  sending = null;
  waiting = [];
  failed = false;
  state = await getInventory().catch(() => null);
  listener('closed');
}

// Loads the counts made on other devices, after sending those of this one.
export function refreshInventory(): Promise<void> {
  return enqueue(async () => {
    if (hasUnsent()) {
      await sendAll();
      return;
    }
    state = await getInventory();
    listener('changed');
  });
}

// Runs a request that changes the inventory. When another device closed it,
// loads what replaced it before throwing.
async function update(run: () => Promise<InventoryResponse>): Promise<void> {
  try {
    state = await run();
    listener('changed');
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      await reloadAfterClose();
    }
    throw error;
  }
}

// Sends what is left, then runs a request on the inventory shown. Throws when
// the server cannot be reached, with nothing lost.
function withInventory(run: (inventory: Inventory) => Promise<InventoryResponse>): Promise<void> {
  return enqueue(async () => {
    const shownId = state?.inventory?.id;
    await sendAll();
    if (hasUnsent()) {
      throw new Error('Some counts could not be sent');
    }
    const inventory = state?.inventory ?? null;
    if (inventory?.id !== shownId) {
      throw new ApiError(409, 'This inventory is closed');
    }
    if (inventory !== null) {
      await update(() => run(inventory));
    }
  });
}

export function finishCrate(crateId: number | null): Promise<void> {
  return withInventory(({ id }) => markCrateDone({ inventoryId: id, crateId }));
}

export function applyCounts(): Promise<void> {
  return withInventory(({ id }) => applyInventory({ inventoryId: id }));
}

// Starts at 0, in place of the inventory shown if there is one. Its last taps
// go with it.
export function startCounting(): Promise<void> {
  return enqueue(async () => {
    window.clearTimeout(timer);
    sending = null;
    waiting = [];
    failed = false;
    await update(() => startInventory({ replaces: state?.inventory?.id ?? null }));
  });
}

// The phone may suspend the app as soon as it goes to the background.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && hasUnsent()) {
    void send();
  }
});
window.addEventListener('online', () => {
  if (hasUnsent()) {
    void send();
  }
});
