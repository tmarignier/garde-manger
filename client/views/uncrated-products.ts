import { changeCrateProducts, errorMessage, listCategories, listCrates, listProducts } from '../api.ts';
import { groupProducts } from '../../shared/products.ts';
import type { Category, Crate, Product } from '../../shared/types.ts';
import { h, messageLine, reloadOnReturn } from '../dom.ts';

// The products in no crate yet, each with the choice of a crate.
export function uncratedProductsView(): HTMLElement {
  let crates: Crate[] = [];

  const message = messageLine();
  const summary = h('p', { class: 'message' }, 'Chargement…');
  const list = h('div', {});

  async function refresh(): Promise<void> {
    try {
      let categories: Category[];
      let products: Product[];
      [crates, categories, products] = await Promise.all([listCrates(), listCategories(), listProducts()]);
      const uncrated = products.filter((product) => product.crateIds.length === 0);
      summary.textContent =
        uncrated.length === 0
          ? 'Tous les produits sont rangés dans une caisse.'
          : 'Choisissez la caisse de chaque produit. Pour en ranger plusieurs d’un coup, ouvrez plutôt la caisse.';
      list.replaceChildren(
        ...groupProducts(uncrated, categories).map((group) =>
          h(
            'section',
            { class: 'category' },
            h('h3', {}, group.category?.name ?? 'Sans catégorie'),
            h('ul', { class: 'shopping-items' }, ...group.products.map(productItem)),
          ),
        ),
      );
    } catch (error) {
      summary.textContent = '';
      message.show(errorMessage(error));
    }
  }

  function productItem(product: Product): HTMLLIElement {
    const select = h(
      'select',
      { 'aria-label': `Ranger dans : ${product.name}` },
      h('option', { value: '' }, 'Ranger dans…'),
      ...crates.map((crate) => h('option', { value: String(crate.id) }, crate.name)),
    );
    // The product stays on screen with its new crate, so that a wrong choice
    // can be changed at once.
    let currentId: number | null = null;
    select.addEventListener('change', () => {
      const nextId = select.value === '' ? null : Number(select.value);
      select.disabled = true;
      message.show('');
      void (async () => {
        try {
          if (nextId !== null) {
            await changeCrateProducts(nextId, { add: [product.id], remove: [] });
          }
          if (currentId !== null) {
            await changeCrateProducts(currentId, { add: [], remove: [product.id] });
          }
          currentId = nextId;
          select.disabled = false;
        } catch (error) {
          message.show(errorMessage(error, { 404: 'Cette caisse a été supprimée entre-temps.' }));
          await refresh();
        }
      })();
    });
    return h('li', { class: 'uncrated-row' }, h('span', { class: 'item-name' }, product.name), select);
  }

  const view = h(
    'section',
    {},
    h('a', { class: 'back-link', href: '#/crates' }, '‹ Caisses'),
    h('h2', {}, 'Sans caisse'),
    summary,
    message.element,
    list,
  );
  reloadOnReturn(view, refresh);
  void refresh();
  return view;
}
