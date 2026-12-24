import {
  changeCrateProducts,
  deleteCrate,
  errorMessage,
  listCategories,
  listCrates,
  listProducts,
  renameCrate,
} from '../api.ts';
import { CRATE_NAME_MAX_LENGTH, groupProducts, matchesSearch, matchesStockFilter } from '../../shared/products.ts';
import type { ProductGroup } from '../../shared/products.ts';
import type { Category, Crate, Product } from '../../shared/types.ts';
import { field, h, messageLine, reloadOnReturn, whileSubmitting } from '../dom.ts';
import { countLabel } from '../format.ts';
import { categoryFilter } from './category-filter.ts';

type Scope = 'all' | 'in' | 'none';

const scopeLabels: Record<Scope, string> = {
  all: 'Tous',
  in: 'Dans cette caisse',
  none: 'Sans caisse',
};

// One crate: its name, and every product to check when it is stored there.
// Each check is saved at once.
export function crateProductsView(crateId: number): HTMLElement {
  let crate: Crate | null = null;
  let crates: Crate[] = [];
  let categories: Category[] = [];
  let products: Product[] = [];
  let scope: Scope = 'all';
  // The changes are sent one after the other, so that the last tap on a
  // product is the one the server keeps.
  let saving: Promise<void> = Promise.resolve();
  let writeCount = 0;

  const title = h('h2', {}, 'Chargement…');
  const message = messageLine();
  const summary = h('p', { class: 'summary' });
  const list = h('div', { class: 'stock' });
  const search = h('input', {
    type: 'search',
    name: 'search',
    placeholder: 'Rechercher un produit',
    'aria-label': 'Rechercher un produit',
    autocomplete: 'off',
  });
  const scopes = h('div', { class: 'chips', role: 'group', 'aria-label': 'Choisir les produits affichés' });
  const filter = categoryFilter(render);
  const renameSlot = h('div');
  const renameButton = h('button', { type: 'button', class: 'link' }, 'Renommer');
  const deleteButton = h('button', { type: 'button', class: 'link' }, 'Supprimer');
  const header = h('div', { class: 'stock-header' }, h('div', { class: 'toolbar' }, search), scopes);
  const content = h('div', {}, h('div', { class: 'crate-actions' }, renameButton, deleteButton), renameSlot, header, filter.element, summary, list);
  content.hidden = true;

  async function refresh(): Promise<void> {
    try {
      let writesBefore: number;
      let loaded: [Crate[], Category[], Product[]];
      // Products loaded while checks were being sent would undo them on screen.
      do {
        await saving;
        writesBefore = writeCount;
        loaded = await Promise.all([listCrates(), listCategories(), listProducts()]);
      } while (writeCount !== writesBefore);
      [crates, categories, products] = loaded;
      crate = crates.find((existing) => existing.id === crateId) ?? null;
      content.hidden = crate === null;
      title.textContent = crate?.name ?? 'Cette caisse n’existe plus';
      render();
    } catch (error) {
      if (crate === null) {
        title.textContent = 'Caisse';
      }
      message.show(errorMessage(error));
    }
  }

  function isIn(product: Product): boolean {
    return product.crateIds.includes(crateId);
  }

  function inScope(product: Product): boolean {
    return scope === 'all' || (scope === 'in' ? isIn(product) : product.crateIds.length === 0);
  }

  function render(): void {
    filter.update(categories, products);
    updateCounts();
    const names = new Map(categories.map((category) => [category.id, category.name]));
    const shown = products.filter(
      (product) =>
        inScope(product) &&
        matchesStockFilter(product, filter.value()) &&
        matchesSearch(product, search.value, product.categoryId === null ? '' : names.get(product.categoryId)),
    );
    const groups = groupProducts(shown, categories);
    list.replaceChildren(
      ...(groups.length > 0
        ? groups.map(groupSection)
        : [h('p', { class: 'message' }, products.length === 0 ? 'Aucun produit dans le stock.' : 'Aucun produit à afficher.')]),
    );
  }

  // The list stays as it is after a check, so that a product does not vanish
  // under the thumb when it leaves the chosen chip.
  function updateCounts(): void {
    const inside = products.filter(isIn).length;
    summary.textContent = inside === 0 ? 'Cette caisse est vide.' : `${countLabel(inside)} dans cette caisse.`;
    const counts: Partial<Record<Scope, number>> = {
      in: inside,
      none: products.filter((product) => product.crateIds.length === 0).length,
    };
    const hadFocus = scopes.contains(document.activeElement);
    scopes.replaceChildren(
      ...(['all', 'in', 'none'] as const).map((key) => {
        const count = counts[key];
        const chip = h(
          'button',
          { type: 'button', class: 'chip', 'aria-pressed': key === scope ? 'true' : 'false' },
          scopeLabels[key],
          count === undefined ? null : h('span', { class: 'chip-count' }, String(count)),
        );
        chip.addEventListener('click', () => {
          scope = key;
          render();
        });
        return chip;
      }),
    );
    if (hadFocus) {
      scopes.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
    }
  }

  function groupSection(group: ProductGroup): HTMLElement {
    const name = group.category?.name ?? 'Sans catégorie';
    const ids = new Set(group.products.map((product) => product.id));
    const checkAll = h(
      'button',
      { type: 'button', class: 'link', 'aria-label': `Tout cocher : ${name}` },
      'Tout cocher',
    );
    const current = (): Product[] => products.filter((product) => ids.has(product.id));
    const updateCheckAll = (): void => {
      checkAll.hidden = current().every(isIn);
    };
    const rows = h('ul', { class: 'shopping-items' });
    const fill = (): void => {
      rows.replaceChildren(...group.products.map((product) => productItem(product.id, updateCheckAll)));
      updateCheckAll();
    };
    checkAll.addEventListener('click', () => {
      setProducts(
        current()
          .filter((product) => !isIn(product))
          .map((product) => product.id),
        true,
      );
      fill();
    });
    fill();
    return h('section', { class: 'category' }, h('h3', { class: 'crate-group' }, name, checkAll), rows);
  }

  function productItem(id: number, onToggle: () => void): HTMLLIElement {
    const product = products.find((existing) => existing.id === id);
    if (product === undefined) {
      return h('li');
    }
    const checkbox = h('input', { type: 'checkbox', checked: isIn(product) });
    checkbox.addEventListener('change', () => {
      setProducts([id], checkbox.checked);
      onToggle();
    });
    const others = crates.filter((other) => other.id !== crateId && product.crateIds.includes(other.id));
    return h(
      'li',
      {},
      h(
        'label',
        { class: 'check-row' },
        checkbox,
        h('span', { class: 'item-name' }, product.name),
        others.length === 0
          ? null
          : h('span', { class: 'other-crates' }, `aussi ${others.map((other) => other.name).join(', ')}`),
      ),
    );
  }

  function setProducts(ids: readonly number[], inside: boolean): void {
    const changed = new Set(ids);
    products = products.map((product) => {
      if (!changed.has(product.id)) {
        return product;
      }
      const others = product.crateIds.filter((id) => id !== crateId);
      return { ...product, crateIds: inside ? [...others, crateId] : others };
    });
    updateCounts();
    message.show('');
    writeCount++;
    saving = saving
      .then(() => changeCrateProducts(crateId, { add: inside ? [...ids] : [], remove: inside ? [] : [...ids] }))
      .catch((error: unknown) => {
        message.show(errorMessage(error, { 404: 'Cette caisse a été supprimée entre-temps.' }));
        void refresh();
      });
  }

  renameButton.addEventListener('click', () => {
    if (renameSlot.childElementCount > 0) {
      renameSlot.replaceChildren();
    } else if (crate !== null) {
      renameSlot.replaceChildren(renameForm(crate));
      renameSlot.querySelector('input')?.select();
    }
  });

  function renameForm(current: Crate): HTMLFormElement {
    const name = h('input', {
      type: 'text',
      name: 'crate-name',
      required: true,
      maxlength: String(CRATE_NAME_MAX_LENGTH),
      autocomplete: 'off',
      autocapitalize: 'sentences',
      value: current.name,
    });
    const cancel = h('button', { type: 'button', class: 'secondary' }, 'Annuler');
    const formMessage = messageLine();
    const form = h(
      'form',
      { class: 'inline-form' },
      field('Nouveau nom', name),
      h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Enregistrer'), cancel),
      formMessage.element,
    );
    cancel.addEventListener('click', () => renameSlot.replaceChildren());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void whileSubmitting(form, async () => {
        try {
          await renameCrate(crateId, name.value);
          renameSlot.replaceChildren();
          await refresh();
        } catch (error) {
          formMessage.show(
            errorMessage(error, {
              400: 'Nom de caisse invalide.',
              404: 'Cette caisse a été supprimée entre-temps.',
              409: 'Une autre caisse porte déjà ce nom.',
            }),
          );
        }
      });
    });
    return form;
  }

  deleteButton.addEventListener('click', () => {
    if (crate === null || !window.confirm(`Supprimer « ${crate.name} » ? Ses produits restent dans le stock.`)) {
      return;
    }
    deleteButton.disabled = true;
    void (async () => {
      try {
        await saving;
        await deleteCrate(crateId);
        location.hash = '#/crates';
      } catch (error) {
        deleteButton.disabled = false;
        message.show(errorMessage(error, { 404: 'Cette caisse a déjà été supprimée.' }));
      }
    })();
  });

  search.addEventListener('input', render);

  const view = h(
    'section',
    {},
    h('a', { class: 'back-link', href: '#/crates' }, '‹ Caisses'),
    title,
    message.element,
    content,
  );
  // The category titles stay under the header while the list scrolls.
  new ResizeObserver(() => {
    view.style.setProperty('--header-height', `${header.offsetHeight}px`);
  }).observe(header);
  reloadOnReturn(view, refresh);
  void refresh();
  return view;
}
