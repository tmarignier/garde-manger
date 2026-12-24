import {
  checkProduct,
  errorMessage,
  getShoppingList,
  listCategories,
  uncheckProduct,
  updateProduct,
} from '../api.ts';
import { nextToOrder, orderQueue, orderShop } from '../../shared/online-order.ts';
import { SHOP_URL_MAX_LENGTH, parseShopUrl, shopLinkText } from '../../shared/products.ts';
import type { Category, Product, ShoppingListItem, ShoppingListResponse } from '../../shared/types.ts';
import { h, messageLine, reloadOnReturn } from '../dom.ts';
import { countLabel, formatQuantity, withUnit } from '../format.ts';
import { loadOrder, saveOrder, setUnavailable, startOrder } from '../order-progress.ts';

export const ORDER_HASH = '#/shopping-list/order';
const LIST_HASH = '#/shopping-list';

// The guided online order: one product at a time, with its quantity and its
// pages on the shop. The person adds it to the cart there, comes back and goes
// on to the next. The app never fills the cart nor pays.
export function onlineOrderView(): HTMLElement {
  let list: ShoppingListResponse | null = null;
  let categories: Category[] = [];
  // What is typed for the product shown, kept when the list reloads.
  let shownId: number | null = null;
  let quantity = 1;
  let typedLink = '';

  const message = messageLine();
  const content = h('div', {}, h('p', { class: 'message' }, 'Chargement…'));

  async function refresh(): Promise<void> {
    try {
      [list, categories] = await Promise.all([getShoppingList(), listCategories()]);
      message.show('');
      if (loadOrder().queue.length === 0) {
        startOrder(orderQueue(list.items, categories));
      }
      render();
    } catch (error) {
      if (list === null) {
        content.replaceChildren();
      }
      message.show(errorMessage(error));
    }
  }

  function findItem(id: number | undefined): ShoppingListItem | undefined {
    return list?.items.find((item) => item.product.id === id);
  }

  // Added, not available, or no longer on the list.
  function isDealtWith(id: number): boolean {
    const item = findItem(id);
    return item === undefined || item.boughtQuantity !== null || loadOrder().unavailable.includes(id);
  }

  function render(): void {
    const { queue, index } = loadOrder();
    const item = findItem(queue[index]);
    if (item !== undefined) {
      content.replaceChildren(productScreen(item));
      return;
    }
    // Deleted or bought on another device meanwhile: goes on without it.
    const next = nextToOrder(queue, index, isDealtWith);
    if (next < queue.length) {
      goTo(next);
    } else {
      shownId = null;
      content.replaceChildren(summaryScreen());
    }
  }

  function goTo(index: number): void {
    saveOrder({ index, opened: false });
    shownId = null;
    render();
    window.scrollTo(0, 0);
  }

  function restart(ids: number[]): void {
    startOrder(ids);
    shownId = null;
    render();
    window.scrollTo(0, 0);
  }

  function productScreen(item: ShoppingListItem): HTMLElement {
    const { product } = item;
    const { queue, index, opened } = loadOrder();
    if (shownId !== product.id) {
      shownId = product.id;
      quantity = item.boughtQuantity ?? Math.max(1, item.quantityToBuy);
      typedLink = '';
    }
    const category = categories.find((existing) => existing.id === product.categoryId)?.name ?? 'Sans catégorie';
    const hasLinks = product.shopLinks.length > 0;
    const addButton = h('button', { type: 'button', class: 'order-added' }, 'Ajouté au panier, suivant ›');
    // Stands out once the product's page was opened: it is then the next step.
    addButton.dataset['ready'] = opened || !hasLinks ? 'true' : 'false';
    const previousButton = h('button', { type: 'button', class: 'secondary', disabled: index === 0 }, '‹ Précédent');
    const unavailableButton = h('button', { type: 'button', class: 'secondary' }, 'Indisponible');
    const buttons = [addButton, previousButton, unavailableButton];

    // Runs an answer, then shows the next product. Nothing moves when it fails.
    function answer(run: () => Promise<void>, next: () => number): void {
      const states = buttons.map((button) => button.disabled);
      for (const button of buttons) {
        button.disabled = true;
      }
      message.show('');
      void (async () => {
        try {
          if (await saveTypedLink(product)) {
            await run();
            goTo(next());
          }
        } catch (error) {
          message.show(errorMessage(error, { 404: `« ${product.name} » a été supprimé entre-temps.` }));
          window.scrollTo(0, 0);
          await refresh();
        } finally {
          buttons.forEach((button, position) => {
            button.disabled = states[position] ?? false;
          });
        }
      })();
    }
    const following = (): number => nextToOrder(queue, index + 1, isDealtWith);

    addButton.addEventListener('click', () =>
      answer(async () => {
        await checkProduct(product.id, quantity);
        setUnavailable(product.id, false);
        setBought(product.id, quantity);
      }, following),
    );
    unavailableButton.addEventListener('click', () =>
      answer(async () => {
        if (item.boughtQuantity !== null) {
          await uncheckProduct(product.id);
        }
        setUnavailable(product.id, true);
        setBought(product.id, null);
      }, following),
    );
    previousButton.addEventListener('click', () => answer(async () => {}, () => index - 1));

    const progress = h('progress', {
      max: String(queue.length),
      value: String(index),
      'aria-label': 'Avancement de la commande',
    });
    const status =
      item.boughtQuantity !== null
        ? 'Déjà dans le panier.'
        : loadOrder().unavailable.includes(product.id)
          ? 'Indisponible à la dernière commande.'
          : '';
    return h(
      'div',
      { class: 'order' },
      h(
        'div',
        { class: 'order-top' },
        h('a', { class: 'back-link', href: LIST_HASH }, '‹ Liste'),
        h('span', { class: 'muted' }, `${index + 1} sur ${queue.length}`),
      ),
      progress,
      h('p', { class: 'muted order-category' }, category),
      h('h2', { class: 'order-name' }, product.name),
      h(
        'p',
        { class: 'muted' },
        `Il en reste ${formatQuantity(product.quantity)}, vous en voulez ${withUnit(product.wantedQuantity, product.unit)}.`,
      ),
      status === '' ? null : h('p', { class: 'order-status' }, status),
      quantityStepper(),
      hasLinks ? shopLinks(product, addButton) : linkField(product),
      h(
        'div',
        { class: 'purchase-bar' },
        addButton,
        h('div', { class: 'order-secondary' }, previousButton, unavailableButton),
      ),
    );
  }

  function setBought(id: number, bought: number | null): void {
    if (list !== null) {
      list = {
        ...list,
        items: list.items.map((item) => (item.product.id === id ? { ...item, boughtQuantity: bought } : item)),
      };
    }
  }

  function quantityStepper(): HTMLElement {
    const value = h('span', { class: 'order-quantity-value', role: 'status' }, formatQuantity(quantity));
    const minus = h('button', { type: 'button', class: 'step secondary', 'aria-label': '1 de moins' }, '−');
    const plus = h('button', { type: 'button', class: 'step secondary', 'aria-label': '1 de plus' }, '+');
    function change(delta: number): void {
      quantity = Math.max(1, quantity + delta);
      value.textContent = formatQuantity(quantity);
      minus.disabled = quantity <= 1;
    }
    minus.disabled = quantity <= 1;
    minus.addEventListener('click', () => change(-1));
    plus.addEventListener('click', () => change(1));
    return h(
      'div',
      { class: 'order-quantity' },
      h('span', {}, 'Quantité à ajouter'),
      h('div', { class: 'stepper' }, minus, value, plus),
    );
  }

  function shopLinks(product: Product, addButton: HTMLButtonElement): HTMLElement {
    return h(
      'div',
      { class: 'order-links' },
      h('p', {}, product.shopLinks.length > 1 ? 'Ouvrir une des fiches' : 'Ouvrir la fiche'),
      ...product.shopLinks.map((link) => {
        const anchor = h(
          'a',
          { class: 'order-link', href: link.url, target: '_blank', rel: 'noopener noreferrer' },
          h('span', {}, shopLinkText(link)),
          h('span', { 'aria-hidden': 'true' }, '↗'),
        );
        anchor.addEventListener('click', () => {
          saveOrder({ opened: true });
          addButton.dataset['ready'] = 'true';
        });
        return anchor;
      }),
    );
  }

  function linkField(product: Product): HTMLElement {
    const input = h('input', {
      type: 'text',
      name: 'shop-link-url',
      inputmode: 'url',
      autocomplete: 'off',
      autocapitalize: 'none',
      spellcheck: 'false',
      maxlength: String(SHOP_URL_MAX_LENGTH),
      placeholder: 'Collez l’adresse de la fiche',
      value: typedLink,
      'aria-label': `Lien de commande : ${product.name}`,
    });
    input.addEventListener('input', () => {
      typedLink = input.value;
      message.show('');
    });
    const shop = orderShop(list?.items ?? []);
    return h(
      'div',
      { class: 'order-links' },
      h('p', {}, 'Pas encore de lien'),
      input,
      h('p', { class: 'muted' }, 'Trouvez le produit sur le site : son lien servira aux prochaines commandes. '),
      shop === null
        ? null
        : h('a', { class: 'shop-link', href: shop.url, target: '_blank', rel: 'noopener noreferrer' }, `Ouvrir ${shop.name} ↗`),
    );
  }

  // Adds the pasted link to the product. Returns false when it is not a link.
  async function saveTypedLink(product: Product): Promise<boolean> {
    if (typedLink.trim() === '') {
      return true;
    }
    const url = parseShopUrl(typedLink);
    if (url === null) {
      message.show('Ce lien n’est pas une adresse web, par exemple https://lafourche.fr/…');
      window.scrollTo(0, 0);
      return false;
    }
    const { name, categoryId, unit, wantedQuantity } = product;
    const saved = await updateProduct(product.id, {
      name,
      categoryId,
      unit,
      wantedQuantity,
      shopLinks: [...product.shopLinks, { label: '', url }],
    });
    typedLink = '';
    if (list !== null) {
      list = {
        ...list,
        items: list.items.map((item) => (item.product.id === saved.id ? { ...item, product: saved } : item)),
      };
    }
    return true;
  }

  function summaryScreen(): HTMLElement {
    const items = list?.items ?? [];
    const { unavailable } = loadOrder();
    const added = items.filter((item) => item.boughtQuantity !== null);
    const missing = items.filter((item) => item.boughtQuantity === null && unavailable.includes(item.product.id));
    const left = items.filter((item) => item.boughtQuantity === null && !unavailable.includes(item.product.id));
    const shop = orderShop(items);
    const goOn = h('button', { type: 'button', class: 'link' }, 'Continuer');
    goOn.addEventListener('click', () => {
      const ids = new Set(left.map((item) => item.product.id));
      restart(orderQueue(items, categories).filter((id) => ids.has(id)));
    });
    return h(
      'div',
      { class: 'order' },
      h('a', { class: 'back-link', href: LIST_HASH }, '‹ Liste'),
      h('h2', {}, left.length === 0 ? 'Tout est passé en revue' : 'Il reste des produits à commander'),
      h(
        'p',
        { class: 'muted' },
        `${added.length === 0 ? 'Aucun produit' : countLabel(added.length)} dans le panier.${added.length === 0 ? '' : ' Il reste à payer sur le site.'}`,
      ),
      summarySection(
        'Dans le panier',
        added.map((item) => summaryRow(`${item.product.name} × ${formatQuantity(item.boughtQuantity ?? 0)}`)),
      ),
      summarySection(
        'Indisponibles, gardés sur la liste',
        missing.map((item) => {
          const retry = h(
            'button',
            { type: 'button', class: 'link', 'aria-label': `Reprendre : ${item.product.name}` },
            'Reprendre',
          );
          retry.addEventListener('click', () => restart([item.product.id]));
          return summaryRow(`${item.product.name} × ${formatQuantity(item.quantityToBuy)}`, retry);
        }),
      ),
      summarySection('Pas encore commandés', [
        ...left.map((item) => summaryRow(`${item.product.name} × ${formatQuantity(item.quantityToBuy)}`)),
        ...(left.length === 0 ? [] : [h('li', {}, goOn)]),
      ]),
      summarySection(
        'À acheter ailleurs',
        (list?.extraItems ?? []).filter((extra) => !extra.checked).map((extra) => summaryRow(extra.name)),
      ),
      h(
        'div',
        { class: 'purchase-bar' },
        shop?.cartUrl == null || added.length === 0
          ? null
          : h(
              'a',
              { class: 'order-link', href: shop.cartUrl, target: '_blank', rel: 'noopener noreferrer' },
              h('span', {}, `Voir mon panier ${shop.name}`),
              h('span', { 'aria-hidden': 'true' }, '↗'),
            ),
        h('p', { class: 'muted' }, 'À la livraison, validez les achats depuis la liste : le stock sera à jour.'),
      ),
    );
  }

  function summarySection(title: string, rows: HTMLLIElement[]): HTMLElement | null {
    return rows.length === 0 ? null : h('section', {}, h('h3', {}, title), h('ul', { class: 'order-summary' }, ...rows));
  }

  function summaryRow(text: string, action: HTMLElement | null = null): HTMLLIElement {
    return h('li', {}, h('span', {}, text), action);
  }

  const view = h('section', {}, message.element, content);
  reloadOnReturn(view, refresh);
  void refresh();
  return view;
}
