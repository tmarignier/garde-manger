// Where the guided order stands on this device. Kept in storage: the phone may
// reload the app while the shop's website is open.

export type OrderProgress = {
  // The products of this pass, and the position of the one shown. Past the
  // last one, the summary is shown.
  queue: number[];
  index: number;
  // Whether a page of the product shown was opened.
  opened: boolean;
  // The products the shop did not have the last time.
  unavailable: number[];
};

const ORDER_KEY = 'garde-manger.online-order';

function isIds(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'number');
}

let current: OrderProgress | null = null;

export function loadOrder(): OrderProgress {
  if (current !== null) {
    return current;
  }
  current = { queue: [], index: 0, opened: false, unavailable: [] };
  try {
    const data: unknown = JSON.parse(localStorage.getItem(ORDER_KEY) ?? 'null');
    if (
      typeof data === 'object' &&
      data !== null &&
      'queue' in data &&
      'index' in data &&
      'opened' in data &&
      'unavailable' in data &&
      isIds(data.queue) &&
      typeof data.index === 'number' &&
      typeof data.opened === 'boolean' &&
      isIds(data.unavailable)
    ) {
      current = { queue: data.queue, index: data.index, opened: data.opened, unavailable: data.unavailable };
    }
  } catch {
    // Unreadable or unavailable storage: the order starts over, the products
    // already added are checked on the server.
  }
  return current;
}

export function saveOrder(change: Partial<OrderProgress>): OrderProgress {
  current = { ...loadOrder(), ...change };
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(current));
  } catch {
    // See loadOrder.
  }
  return current;
}

// A new pass asks again for the products that were not available.
export function startOrder(queue: number[]): void {
  const unavailable = loadOrder().unavailable.filter((id) => !queue.includes(id));
  saveOrder({ queue, index: 0, opened: false, unavailable });
}

export function setUnavailable(id: number, unavailable: boolean): void {
  const others = loadOrder().unavailable.filter((existing) => existing !== id);
  saveOrder({ unavailable: unavailable ? [...others, id] : others });
}
