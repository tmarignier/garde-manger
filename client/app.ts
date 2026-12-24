import { getHealth, setUnauthorizedHandler } from './api.ts';
import { h } from './dom.ts';
import { handleHomeAssistantSafeArea, isEmbedded } from './home-assistant.ts';
import { CRATES_HASH, cratesView } from './views/crates.ts';
import { inventoryView } from './views/inventory.ts';
import { ORDER_HASH, onlineOrderView } from './views/online-order.ts';
import { shoppingView } from './views/shopping.ts';
import { stockView } from './views/stock.ts';

// Screens of the app, chosen by the URL hash and linked at the top.
const pages = {
  stock: { hash: '#/', label: 'Stock' },
  crates: { hash: CRATES_HASH, label: 'Caisses' },
  inventory: { hash: '#/inventory', label: 'Inventaire' },
  shopping: { hash: '#/shopping-list', label: 'Courses' },
} as const;

type Page = keyof typeof pages;

// Inside Home Assistant the app is shown in a frame under Home Assistant's own
// bar, which already names it: the page then leaves out its title.
if (isEmbedded()) {
  document.documentElement.dataset.embedded = 'true';
  handleHomeAssistantSafeArea();
}

const pageKeys: readonly Page[] = ['stock', 'crates', 'inventory', 'shopping'];

function currentPage(): Page {
  if (location.hash === pages.shopping.hash || location.hash === ORDER_HASH) {
    return 'shopping';
  }
  if (location.hash === pages.crates.hash || location.hash.startsWith(`${pages.crates.hash}/`)) {
    return 'crates';
  }
  if (location.hash === pages.inventory.hash) {
    return 'inventory';
  }
  return 'stock';
}

function pageView(page: Page): HTMLElement {
  switch (page) {
    case 'stock':
      return stockView();
    case 'crates':
      return cratesView();
    case 'inventory':
      return inventoryView();
    case 'shopping':
      return location.hash === ORDER_HASH ? onlineOrderView() : shoppingView();
  }
}

function createApp(root: HTMLElement): void {
  function showPage(): void {
    const current = currentPage();
    const links = pageKeys.map((key) =>
      h('a', { href: pages[key].hash, 'aria-current': key === current ? 'page' : undefined }, pages[key].label),
    );
    root.replaceChildren(h('nav', { class: 'main-nav' }, ...links), pageView(current));
  }

  // The Home Assistant session has expired, or the app was not opened from
  // Home Assistant.
  function showUnauthorized(): void {
    const reload = h('button', { type: 'button' }, 'Recharger');
    reload.addEventListener('click', () => location.reload());
    root.replaceChildren(
      h(
        'p',
        { class: 'message', 'data-state': 'error' },
        'Home Assistant ne vous reconnaît plus. Rouvrez Garde-manger depuis le menu de Home Assistant.',
      ),
      reload,
    );
  }

  setUnauthorizedHandler(showUnauthorized);
  window.addEventListener('hashchange', () => {
    showPage();
    window.scrollTo(0, 0);
  });
  showPage();
}

// The footer stays empty when the server cannot be reached: the main screen
// already says so.
async function showVersion(element: HTMLElement): Promise<void> {
  const { version } = await getHealth();
  element.textContent = `Version ${version}`;
}

const version = document.querySelector<HTMLElement>('#version');
if (version !== null) {
  void showVersion(version).catch(() => {});
}

const root = document.querySelector<HTMLElement>('#app');
if (root !== null) {
  createApp(root);
}
