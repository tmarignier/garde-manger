import {
  adjustProduct,
  errorMessage,
  listCategories,
  listCrates,
  listFrequentProductIds,
  listProducts,
} from '../api.ts';
import {
  groupProducts,
  hasShopLink,
  isBelowMinimum,
  isOutOfStock,
  matchesSearch,
  matchesStockFilter,
  type StockFilter,
} from '../../shared/products.ts';
import type { Category, Crate, Product } from '../../shared/types.ts';
import { h, messageLine } from '../dom.ts';
import { countLabel, formatQuantity, formatTime } from '../format.ts';
import { categoryFilter } from './category-filter.ts';
import { categoryManager } from './category-manager.ts';
import { productForm, type ProductFormOptions } from './product-form.ts';
import { productHistory } from './product-history.ts';

const FILTERS_KEY = 'garde-manger.stock-filters';

type SavedFilters = { search: string; filter: string };

// The search and filter are kept for the session, so that a trip to the
// shopping list does not lose them. Storage can be unavailable (private
// browsing): they then reset with the screen.
function loadFilters(): SavedFilters {
  try {
    const data: unknown = JSON.parse(sessionStorage.getItem(FILTERS_KEY) ?? 'null');
    if (
      typeof data === 'object' &&
      data !== null &&
      'search' in data &&
      'filter' in data &&
      typeof data.search === 'string' &&
      typeof data.filter === 'string'
    ) {
      return { search: data.search, filter: data.filter };
    }
  } catch {
    // Unreadable or unavailable storage: start without search or filter.
  }
  return { search: '', filter: 'all' };
}

function saveFilters(filters: SavedFilters): void {
  try {
    sessionStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {
    // See loadFilters.
  }
}

const COLLAPSED_KEY = 'garde-manger.collapsed-categories';

// The categories folded on this device, by id ('none' for the products
// without a category). Kept between visits; each device folds its own.
function loadCollapsed(): Set<string> {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    if (Array.isArray(data)) {
      return new Set(data.filter((key): key is string => typeof key === 'string'));
    }
  } catch {
    // Unreadable or unavailable storage: every category is open.
  }
  return new Set();
}

function saveCollapsed(collapsed: ReadonlySet<string>): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...collapsed]));
  } catch {
    // See loadCollapsed.
  }
}

function formatUpdate(product: Product): string {
  const date = new Date(product.updatedAt);
  const time = formatTime(date);
  const day =
    date.toDateString() === new Date().toDateString()
      ? `aujourd’hui à ${time}`
      : `le ${date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${time}`;
  return product.updatedByName === null ? `Modifié ${day}` : `Modifié par ${product.updatedByName} ${day}`;
}

// The stock screen: products grouped by category, search and quick + and −
// buttons. The product form and the category settings have their own files.
export function stockView(): HTMLElement {
  let products: Product[] = [];
  let categories: Category[] = [];
  let crates: Crate[] = [];
  let frequentIds: ReadonlySet<number> = new Set();
  let loaded = false;

  const search = h('input', {
    type: 'search',
    name: 'search',
    placeholder: 'Rechercher un produit',
    'aria-label': 'Rechercher un produit',
    autocomplete: 'off',
  });
  const filter = categoryFilter(onFilterChange, { statuses: true });
  const saved = loadFilters();
  search.value = saved.search;
  filter.restore(saved.filter);
  const addButton = h('button', { type: 'button' }, 'Ajouter');
  const addSlot = h('div');
  const message = messageLine();
  const summary = h('p', { class: 'summary' });
  const list = h('div', { class: 'stock' });
  const collapsed = loadCollapsed();
  const categorySettings = categoryManager(refresh);
  const items = new Map<number, HTMLLIElement>();

  async function refresh(): Promise<void> {
    try {
      let frequent: number[];
      [products, categories, crates, frequent] = await Promise.all([
        listProducts(),
        listCategories(),
        listCrates(),
        listFrequentProductIds(),
      ]);
      frequentIds = new Set(frequent);
      loaded = true;
      render();
    } catch (error) {
      message.show(errorMessage(error));
    }
  }

  function onFilterChange(): void {
    saveFilters({ search: search.value, filter: filter.state() });
    render();
  }

  function render(): void {
    items.clear();
    if (loaded) {
      filter.update(categories, products, frequentIds);
    }
    const query = search.value.trim();
    const current = filter.value();
    const shown = products.filter(
      (product) => matchesStockFilter(product, current, frequentIds) && matchesSearch(product, query, categoryNameOf(product)),
    );
    const groups = groupProducts(shown, categories);
    // Left empty when nothing is shown: the list then says why.
    summary.textContent =
      !loaded || shown.length === 0
        ? ''
        : shown.length === products.length
          ? `${countLabel(products.length)} dans le stock.`
          : `${countLabel(shown.length)} sur ${products.length}.`;
    // Folding only applies to the whole stock: a search or a filter shows
    // everything it finds.
    const foldable = query === '' && current === 'all';
    if (!loaded) {
      list.replaceChildren(h('p', { class: 'message' }, 'Chargement…'));
    } else if (products.length === 0) {
      list.replaceChildren(
        h('p', { class: 'message' }, 'Aucun produit pour l’instant. Commencez par « Ajouter ».'),
      );
    } else if (groups.length === 0) {
      list.replaceChildren(...noMatch(query, current));
    } else {
      list.replaceChildren(
        ...groups.map((group) => categorySection(group.category, group.products, foldable)),
      );
    }
    categorySettings.update(categories);
  }

  function categoryNameOf(product: Product): string {
    return categories.find((category) => category.id === product.categoryId)?.name ?? '';
  }

  // A category of the list, with its products. Its title shows how many
  // products it has and, on the whole stock, folds or unfolds it.
  function categorySection(category: Category | null, shown: Product[], foldable: boolean): HTMLElement {
    const name = category?.name ?? 'Sans catégorie';
    const products = h('ul', { class: 'products' }, ...shown.map(productItem));
    const count = h('span', { class: 'category-count' }, String(shown.length));
    if (!foldable) {
      return h('section', { class: 'category' }, h('h3', {}, name, count), products);
    }
    const key = category === null ? 'none' : String(category.id);
    const toggle = h(
      'button',
      { type: 'button', class: 'category-toggle', 'aria-expanded': collapsed.has(key) ? 'false' : 'true' },
      name,
      count,
    );
    products.hidden = collapsed.has(key);
    toggle.addEventListener('click', () => {
      if (collapsed.has(key)) {
        collapsed.delete(key);
      } else {
        collapsed.add(key);
      }
      saveCollapsed(collapsed);
      products.hidden = collapsed.has(key);
      toggle.setAttribute('aria-expanded', products.hidden ? 'false' : 'true');
    });
    return h('section', { class: 'category' }, h('h3', {}, toggle), products);
  }

  // What the list says when nothing matches. A search that only finds
  // products outside the filter offers to search the whole stock; one that
  // finds nothing offers to add the product, so it is not added twice.
  function noMatch(query: string, current: StockFilter): Node[] {
    if (query === '') {
      const text =
        current === 'low'
          ? 'Rien à racheter : tout est au-dessus de son seuil minimum.'
          : current === 'out'
            ? 'Aucun produit en rupture.'
            : current === 'frequent'
              ? 'Aucun produit fréquent pour l’instant.'
              : current === 'nolink'
                ? 'Tous les produits ont un lien de commande.'
                : 'Aucun produit dans cette catégorie.';
      return [h('p', { class: 'message' }, text)];
    }
    if (current !== 'all' && products.some((product) => matchesSearch(product, query, categoryNameOf(product)))) {
      const everywhere = h('button', { type: 'button', class: 'secondary' }, 'Chercher dans tout le stock');
      everywhere.addEventListener('click', () => {
        filter.restore('all');
        onFilterChange();
      });
      return [h('p', { class: 'message' }, `Aucun produit de ce filtre ne correspond à « ${query} ».`), everywhere];
    }
    const add = h('button', { type: 'button', class: 'secondary' }, `Ajouter « ${query} »`);
    add.addEventListener('click', () => openAddForm(query));
    return [h('p', { class: 'message' }, `Aucun produit ne correspond à « ${query} ».`), add];
  }

  function replaceProduct(product: Product): void {
    products = products.map((existing) => (existing.id === product.id ? product : existing));
    items.get(product.id)?.replaceWith(productItem(product));
    // Updates the counts of the chips; the list itself is left as is, so that
    // a product does not vanish under the thumb when it leaves the filter.
    filter.update(categories, products, frequentIds);
  }

  function productItem(product: Product): HTMLLIElement {
    const unit = product.unit === '' ? '' : ` ${product.unit}`;
    const nameButton = h('button', { type: 'button', class: 'link product-name' }, product.name);
    const minus = h(
      'button',
      { type: 'button', class: 'step', 'aria-label': `Retirer 1 : ${product.name}`, disabled: product.quantity <= 0 },
      '−',
    );
    const plus = h('button', { type: 'button', class: 'step', 'aria-label': `Ajouter 1 : ${product.name}` }, '+');
    // Shows the product's form or its history under it, or closes what is open.
    const editSlot = h('div');
    function toggle(content: 'form' | 'history'): void {
      const open = editSlot.dataset['content'];
      editSlot.replaceChildren();
      delete editSlot.dataset['content'];
      if (open === content) {
        return;
      }
      editSlot.dataset['content'] = content;
      // Under « Sans lien », the form opens on an empty link, ready to paste.
      const addLink = content === 'form' && filter.value() === 'nolink' && !hasShopLink(product);
      editSlot.append(
        content === 'form'
          ? openProductForm(product, {
              close: () => toggle('form'),
              meta: productMeta(product, () => toggle('history')),
              addLink,
            })
          : productHistory(product),
      );
      if (addLink) {
        editSlot.querySelector<HTMLInputElement>('input[name="shop-link-url"]')?.focus();
      }
    }
    const item = h(
      'li',
      { 'data-low': isBelowMinimum(product) ? 'true' : undefined, 'data-out': isOutOfStock(product) ? 'true' : undefined },
      h(
        'div',
        { class: 'product-row' },
        nameButton,
        h(
          'span',
          { class: 'quantity' },
          `${formatQuantity(product.quantity)}${unit}`,
          isOutOfStock(product)
            ? h('span', { class: 'badge out' }, 'en rupture')
            : isBelowMinimum(product)
              ? h('span', { class: 'badge low' }, 'à racheter')
              : null,
        ),
        h('div', { class: 'stepper' }, minus, plus),
      ),
      editSlot,
    );
    items.set(product.id, item);

    function adjust(delta: number): void {
      minus.disabled = true;
      plus.disabled = true;
      void (async () => {
        try {
          replaceProduct(await adjustProduct(product.id, delta));
        } catch (error) {
          message.show(errorMessage(error, { 404: `« ${product.name} » a été supprimé entre-temps.` }));
          await refresh();
        }
      })();
    }

    minus.addEventListener('click', () => adjust(-1));
    plus.addEventListener('click', () => adjust(1));
    nameButton.addEventListener('click', () => toggle('form'));
    return item;
  }

  // Who changed the product last, with a button to its history. Shown in the
  // product's form, to keep the list one line per product.
  function productMeta(product: Product, showHistory: () => void): HTMLParagraphElement {
    const historyButton = h('button', { type: 'button', class: 'link' }, 'Historique');
    historyButton.addEventListener('click', showHistory);
    return h('p', { class: 'product-meta' }, formatUpdate(product), ' · ', historyButton);
  }

  function openProductForm(
    product: Product | null,
    options: Pick<ProductFormOptions, 'close' | 'meta' | 'name' | 'addLink'>,
  ): HTMLFormElement {
    return productForm(product, {
      ...options,
      categories: () => categories,
      crates,
      onCategoryCreated: (category) => {
        categories = [...categories, category];
      },
      notify: (text) => message.show(text, 'ok'),
      refresh,
    });
  }

  // Opens the form to add a product, or brings back the one already open. A
  // name typed in the search fills the form's name.
  function openAddForm(name = ''): void {
    const open = addSlot.querySelector('form');
    const form =
      open ??
      openProductForm(null, {
        close: () => {
          addSlot.replaceChildren();
          addButton.hidden = false;
        },
        name,
      });
    const nameInput = form.querySelector<HTMLInputElement>('input[name="name"]');
    if (open !== null && name !== '' && nameInput !== null) {
      nameInput.value = name;
    }
    if (open === null) {
      addSlot.replaceChildren(form);
      addButton.hidden = true;
    }
    nameInput?.focus();
  }

  addButton.addEventListener('click', () => openAddForm());
  search.addEventListener('input', onFilterChange);

  // Stays at the top while the list scrolls. Its height places the category
  // titles, which stay under it.
  const header = h('div', { class: 'stock-header' }, h('div', { class: 'toolbar' }, search, addButton), filter.element);
  const view = h(
    'section',
    {},
    header,
    addSlot,
    message.element,
    summary,
    list,
    categorySettings.element,
  );
  // Other family members may have changed the stock while the app was in the
  // background: reload when it comes back.
  function onVisible(): void {
    if (!view.isConnected) {
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('keydown', onKey);
    } else if (document.visibilityState === 'visible') {
      void refresh();
    }
  }
  document.addEventListener('visibilitychange', onVisible);

  // Keyboard shortcuts on a computer: « / » goes to the search, Échap clears it.
  function onKey(event: KeyboardEvent): void {
    if (!view.isConnected) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    const target = event.target;
    const typing =
      target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
    if (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      search.focus();
      search.select();
    } else if (event.key === 'Escape' && target === search && search.value !== '') {
      event.preventDefault();
      search.value = '';
      onFilterChange();
    }
  }
  document.addEventListener('keydown', onKey);
  new ResizeObserver(() => {
    view.style.setProperty('--header-height', `${header.offsetHeight}px`);
  }).observe(header);

  render();
  void refresh();
  return view;
}
