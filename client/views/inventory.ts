import { errorMessage, listCategories, listCrates, listProducts } from '../api.ts';
import { countIn, countedQuantity, crateIdsToCount, productsInCrate } from '../../shared/inventory.ts';
import { groupProducts } from '../../shared/products.ts';
import type { Category, Crate, Inventory, Product } from '../../shared/types.ts';
import { h, messageLine, reloadOnReturn } from '../dom.ts';
import { countLabel, formatDay, formatQuantity, formatTime } from '../format.ts';
import {
  applyCounts,
  changeCount,
  finishCrate,
  onInventoryChange,
  refreshInventory,
  sendFailed,
  shownInventory,
  startCounting,
} from '../inventory-sync.ts';

// How often the counts made on other phones are loaded.
const REFRESH_MS = 10_000;
// Holding a tile this long resets it.
const LONG_PRESS_MS = 500;

const CLOSED_TEXT = 'Cet inventaire a été clos ou recommencé sur un autre appareil.';
const OFFLINE_TEXT = 'Connexion perdue : vos derniers touchers sont gardés ici et seront renvoyés.';

// A tile of the grid, updated in place: rebuilding it under a finger would
// lose the tap or the long press.
type Tile = { element: HTMLButtonElement; update: (inventory: Inventory) => void };

// The inventory: before shopping, tap each product as many times as there are
// left, crate by crate, then get the shopping list.
export function inventoryView(): HTMLElement {
  let products: Product[] = [];
  let categories: Category[] = [];
  let crates: Crate[] = [];
  let loaded = false;
  // The crate shown, null for the products in no crate; undefined until chosen.
  let crateId: number | null | undefined;
  let tiles: Tile[] = [];
  let gridKey = '';

  const message = messageLine();
  const content = h('div', {}, h('p', { class: 'message' }, 'Chargement…'));

  // Parts of the counting screen.
  const progress = h('span', { class: 'inventory-progress' });
  const bar = h('progress', { max: '1', value: '0', 'aria-label': 'Caisses faites' });
  const tabs = h('div', { class: 'chips', role: 'group', 'aria-label': 'Choisir une caisse' });
  const offline = h('p', { class: 'message', 'data-state': 'error', role: 'status' });
  const appliedNote = h('p', { class: 'summary' });
  const grid = h('div');
  const nextButton = h('button', { type: 'button' });
  const restartButton = h('button', { type: 'button', class: 'link' }, 'Tout recommencer à 0');
  const counting = h(
    'div',
    {},
    h('div', { class: 'stock-header' }, h('div', { class: 'inventory-title' }, h('h2', {}, 'Ce qu’il reste'), progress), bar, tabs),
    appliedNote,
    grid,
    h('p', { class: 'inventory-help' }, 'Un toucher ajoute 1. Un appui long remet à 0.'),
    h('p', { class: 'inventory-help' }, restartButton),
    // At the bottom: a message above the grid would move the tiles under the thumb.
    h('div', { class: 'purchase-bar' }, offline, nextButton),
  );

  async function refresh(): Promise<void> {
    try {
      [products, categories, crates] = await Promise.all([
        listProducts(),
        listCategories(),
        listCrates(),
        refreshInventory(),
      ]);
      loaded = true;
      render();
    } catch (error) {
      if (!loaded) {
        content.replaceChildren();
      }
      message.show(errorMessage(error));
    }
  }

  function render(): void {
    const shown = shownInventory();
    if (!loaded || shown === null) {
      return;
    }
    if (products.length === 0) {
      content.replaceChildren(h('p', { class: 'message' }, 'Aucun produit à compter : ajoutez-en dans le stock.'));
      return;
    }
    if (shown.inventory === null) {
      content.replaceChildren(startScreen(shown.checkedProductCount));
      return;
    }
    if (!content.contains(counting)) {
      content.replaceChildren(counting);
    }
    renderCounting(shown.inventory);
  }

  function startScreen(checkedCount: number): HTMLElement {
    if (checkedCount > 0) {
      return h(
        'div',
        {},
        h(
          'p',
          {},
          checkedCount === 1
            ? 'Un produit est coché dans la liste de courses, mais son achat n’est pas validé.'
            : `${checkedCount} produits sont cochés dans la liste de courses, mais leurs achats ne sont pas validés.`,
        ),
        h('p', {}, 'Validez-les ou décochez-les avant de compter, pour ne pas les compter deux fois.'),
        h('p', {}, h('a', { class: 'button-link', href: '#/shopping-list' }, 'Voir la liste de courses')),
      );
    }
    const start = h('button', { type: 'button' }, 'Commencer l’inventaire');
    start.addEventListener('click', () => void begin(start));
    const uncrated = productsInCrate(products, null).length;
    return h(
      'div',
      {},
      h('p', {}, 'Avant les courses, comptez ce qu’il reste, caisse par caisse. Tout part de 0.'),
      h('p', {}, 'La liste de courses ne change qu’à la fin.'),
      uncrated === 0
        ? null
        : h(
            'p',
            { class: 'message' },
            uncrated === 1 ? '1 produit n’est' : `${uncrated} produits ne sont`,
            ' dans aucune caisse. ',
            h('a', { href: '#/crates' }, 'Ranger dans les caisses'),
          ),
      start,
    );
  }

  async function begin(button: HTMLButtonElement): Promise<void> {
    button.disabled = true;
    message.show('');
    try {
      await startCounting();
      crateId = undefined;
      render();
      window.scrollTo(0, 0);
    } catch (error) {
      // Someone started one or checked a purchase meanwhile: the screen shows it.
      message.show(errorMessage(error, { 409: 'La situation a changé sur un autre appareil. Vérifiez puis réessayez.' }));
    } finally {
      button.disabled = false;
    }
  }

  function crateName(id: number | null): string {
    return id === null ? 'Sans caisse' : (crates.find((crate) => crate.id === id)?.name ?? '');
  }

  function renderCounting(inventory: Inventory): void {
    const ids = crateIdsToCount(crates, products);
    if (crateId === undefined || !ids.includes(crateId)) {
      crateId = ids.find((id) => !inventory.doneCrateIds.includes(id)) ?? ids[0];
    }
    const current = crateId;
    if (current === undefined) {
      return;
    }
    const done = ids.filter((id) => inventory.doneCrateIds.includes(id)).length;
    progress.textContent = `${done} / ${ids.length} ${done > 1 ? 'caisses faites' : 'caisse faite'}`;
    bar.max = ids.length;
    bar.value = done;
    offline.textContent = sendFailed() ? OFFLINE_TEXT : '';
    offline.hidden = !sendFailed();
    appliedNote.textContent =
      inventory.appliedAt === null
        ? ''
        : `Liste faite ${formatDay(new Date(inventory.appliedAt)).toLocaleLowerCase('fr')} à ${formatTime(new Date(inventory.appliedAt))}. ${
            inventory.pending ? 'Vos corrections comptent une fois la liste refaite.' : 'Vous pouvez encore corriger.'
          }`;
    renderTabs(ids, current, inventory);
    renderGrid(current, inventory);
    nextButton.textContent =
      nextCrate(ids, current, inventory) === undefined ? 'Caisse faite, voir la liste ›' : 'Caisse faite, suivante ›';
  }

  // The next crate still to do, after the one shown.
  function nextCrate(ids: readonly (number | null)[], current: number | null, inventory: Inventory): number | null | undefined {
    return ids.slice(ids.indexOf(current) + 1).find((id) => !inventory.doneCrateIds.includes(id));
  }

  function renderTabs(ids: readonly (number | null)[], current: number | null, inventory: Inventory): void {
    const labels = ids.map((id) => `${crateName(id)}${inventory.doneCrateIds.includes(id) ? ' ✓' : ''}`);
    const key = JSON.stringify([ids, labels, current]);
    if (tabs.dataset['key'] === key) {
      return;
    }
    tabs.dataset['key'] = key;
    const hadFocus = tabs.contains(document.activeElement);
    tabs.replaceChildren(
      ...ids.map((id, index) => {
        const tab = h(
          'button',
          { type: 'button', class: 'chip', 'aria-pressed': id === current ? 'true' : 'false' },
          labels[index] ?? '',
        );
        tab.addEventListener('click', () => showCrate(id));
        return tab;
      }),
    );
    const pressed = tabs.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (pressed !== null) {
      // Brings the tab into the row, without scrolling the page.
      tabs.scrollLeft = pressed.offsetLeft - (tabs.clientWidth - pressed.offsetWidth) / 2;
      if (hadFocus) {
        pressed.focus({ preventScroll: true });
      }
    }
  }

  function showCrate(id: number | null): void {
    crateId = id;
    render();
    window.scrollTo(0, 0);
  }

  // The tiles are only rebuilt when the products of the crate change.
  function renderGrid(current: number | null, inventory: Inventory): void {
    const groups = groupProducts(productsInCrate(products, current), categories);
    const key = JSON.stringify([
      current,
      crates.map((crate) => [crate.id, crate.name]),
      groups.map((group) => [
        group.category?.name,
        group.products.map((product) => [product.id, product.name, product.unit, product.wantedQuantity, product.crateIds]),
      ]),
    ]);
    if (key !== gridKey) {
      gridKey = key;
      tiles = [];
      const sections = groups.map((group) => {
        const groupTiles = group.products.map((product) => productTile(product, current));
        tiles.push(...groupTiles);
        return { name: group.category?.name ?? 'Sans catégorie', elements: groupTiles.map((tile) => tile.element) };
      });
      // A crate is small: its products make one grid. Those in no crate can be
      // the whole stock: they keep their category titles.
      grid.replaceChildren(
        ...(current === null && sections.length > 1
          ? sections.map(({ name, elements }) =>
              h('section', { class: 'category' }, h('h3', {}, name), h('div', { class: 'tiles' }, ...elements)),
            )
          : [h('div', { class: 'tiles' }, ...sections.flatMap(({ elements }) => elements))]),
      );
    }
    for (const tile of tiles) {
      tile.update(inventory);
    }
  }

  function productTile(product: Product, current: number | null): Tile {
    const quantity = h('span', { class: 'tile-quantity' });
    const note = h('span', { class: 'tile-note' });
    const element = h(
      'button',
      { type: 'button', class: 'tile' },
      h('span', { class: 'tile-name' }, product.name),
      h('span', { class: 'tile-count' }, quantity, product.unit === '' ? null : h('span', { class: 'tile-unit' }, product.unit)),
      note,
    );
    let timer: number | undefined;
    let wasReset = false;

    function reset(): void {
      changeCount({ productId: product.id, crateId: current, reset: true, taps: 0 });
    }
    element.addEventListener('pointerdown', (event) => {
      wasReset = false;
      window.clearTimeout(timer);
      if (event.button === 0) {
        timer = window.setTimeout(() => {
          wasReset = true;
          reset();
        }, LONG_PRESS_MS);
      }
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel'] as const) {
      element.addEventListener(type, () => window.clearTimeout(timer));
    }
    // A long press opens a menu on some phones.
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    element.addEventListener('click', () => {
      // The click that ends a long press must not count one.
      if (wasReset) {
        wasReset = false;
        return;
      }
      changeCount({ productId: product.id, crateId: current, reset: false, taps: 1 });
    });
    element.addEventListener('keydown', (event) => {
      wasReset = false;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        reset();
      }
    });

    return {
      element,
      update(inventory) {
        const here = countIn(inventory.counts, product.id, current);
        const total = countedQuantity(inventory.counts, product);
        const complete = product.wantedQuantity > 0 && total >= product.wantedQuantity;
        quantity.textContent = formatQuantity(here);
        note.textContent = tileNote(product, current, here, total, complete);
        element.dataset['counted'] = here > 0 ? 'true' : 'false';
        element.dataset['complete'] = complete ? 'true' : 'false';
        element.setAttribute(
          'aria-label',
          `${product.name} : ${formatQuantity(here)}${product.unit === '' ? '' : ` ${product.unit}`}, ${note.textContent}`,
        );
      },
    };
  }

  function tileNote(product: Product, current: number | null, here: number, total: number, complete: boolean): string {
    const others = product.crateIds.filter((id) => id !== current);
    if (others.length > 0) {
      const where = others.length === 1 ? crateName(others[0] ?? null) : 'ailleurs';
      return total > here ? `+ ${formatQuantity(total - here)} en ${where}` : `aussi ${where}`;
    }
    return complete ? 'complet' : `voulu : ${formatQuantity(product.wantedQuantity)}`;
  }

  nextButton.addEventListener('click', () => {
    const inventory = shownInventory()?.inventory ?? null;
    if (inventory === null || crateId === undefined) {
      return;
    }
    const current = crateId;
    const next = nextCrate(crateIdsToCount(crates, products), current, inventory);
    nextButton.disabled = true;
    message.show('');
    void (async () => {
      try {
        await finishCrate(current);
        if (next === undefined) {
          await applyCounts();
          location.hash = '#/shopping-list';
        } else {
          showCrate(next);
        }
      } catch (error) {
        message.show(errorMessage(error, { 404: 'Cette caisse a été supprimée entre-temps.', 409: CLOSED_TEXT }));
        window.scrollTo(0, 0);
      } finally {
        nextButton.disabled = false;
      }
    })();
  });

  restartButton.addEventListener('click', () => {
    if (window.confirm(`Remettre à 0 le compte de ${countLabel(products.length)}, dans toutes les caisses ?`)) {
      void begin(restartButton);
    }
  });

  const view = h('section', { class: 'inventory' }, message.element, content);
  onInventoryChange((event) => {
    if (view.isConnected) {
      if (event === 'closed') {
        message.show(CLOSED_TEXT);
      }
      render();
    }
  });
  reloadOnReturn(view, refresh);
  const polling = window.setInterval(() => {
    if (!view.isConnected) {
      window.clearInterval(polling);
    } else if (document.visibilityState === 'visible' && shownInventory()?.inventory != null) {
      // Said on screen by the taps that cannot leave: a missed refresh is not
      // worth a message.
      void refreshInventory().catch(() => {});
    }
  }, REFRESH_MS);
  void refresh();
  return view;
}
