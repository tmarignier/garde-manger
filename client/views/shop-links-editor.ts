import {
  SHOP_LINKS_MAX,
  SHOP_LINK_LABEL_MAX_LENGTH,
  SHOP_URL_MAX_LENGTH,
  parseShopUrl,
} from '../../shared/products.ts';
import type { ShopLink } from '../../shared/types.ts';
import { h } from '../dom.ts';

// The links of the product form: one row per reference of the product on an
// online shop, with a name to tell them apart.
export function shopLinksEditor(initial: readonly ShopLink[], addEmpty: boolean): {
  element: HTMLFieldSetElement;
  read: () => ShopLink[] | null;
} {
  const rows = h('div', { class: 'shop-link-rows' });
  const add = h('button', { type: 'button', class: 'link' }, '+ Ajouter un lien');

  function updateAdd(): void {
    add.hidden = rows.children.length >= SHOP_LINKS_MAX;
  }

  function addRow(link: ShopLink | null): void {
    const label = h('input', {
      type: 'text',
      name: 'shop-link-label',
      maxlength: String(SHOP_LINK_LABEL_MAX_LENGTH),
      autocomplete: 'off',
      autocapitalize: 'sentences',
      placeholder: 'Nom, par exemple Barilla 500 g',
      'aria-label': 'Nom de la référence',
      value: link?.label ?? '',
    });
    const url = h('input', {
      type: 'text',
      inputmode: 'url',
      autocapitalize: 'none',
      spellcheck: 'false',
      name: 'shop-link-url',
      maxlength: String(SHOP_URL_MAX_LENGTH),
      autocomplete: 'off',
      placeholder: 'https://lafourche.fr/…',
      'aria-label': 'Adresse de la fiche du produit',
      value: link?.url ?? '',
    });
    const remove = h('button', { type: 'button', class: 'link remove' }, 'Retirer');
    const row = h('div', { class: 'shop-link-row' }, label, url, remove);
    remove.addEventListener('click', () => {
      row.remove();
      updateAdd();
    });
    rows.append(row);
    updateAdd();
  }

  for (const link of initial) {
    addRow(link);
  }
  if (addEmpty) {
    addRow(null);
  }
  add.addEventListener('click', () => {
    addRow(null);
    rows.lastElementChild?.querySelector('input')?.focus();
  });

  // Rows without an address are left out. Returns null when an address is invalid.
  function read(): ShopLink[] | null {
    const links: ShopLink[] = [];
    for (const row of rows.children) {
      const [label, url] = [...row.querySelectorAll('input')];
      if (label === undefined || url === undefined || url.value.trim() === '') {
        continue;
      }
      const parsed = parseShopUrl(url.value);
      if (parsed === null) {
        url.focus();
        return null;
      }
      links.push({ label: label.value.trim(), url: parsed });
    }
    return links;
  }

  const element = h(
    'fieldset',
    { class: 'shop-links-field' },
    h('legend', {}, 'Liens de commande en ligne (facultatif)'),
    h(
      'p',
      { class: 'hint' },
      'La fiche du produit sur le site où vous commandez (La Fourche, un drive…), une par référence achetée. ',
      'Dans la liste de courses, un bouton ouvre chaque fiche pour l’ajouter au panier.',
    ),
    rows,
    add,
  );
  return { element, read };
}
