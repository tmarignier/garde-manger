import { createCrate, errorMessage, listCrates, listProducts, reorderCrates } from '../api.ts';
import { CRATE_NAME_MAX_LENGTH } from '../../shared/products.ts';
import type { Crate, Product } from '../../shared/types.ts';
import { field, h, messageLine, reloadOnReturn, whileSubmitting } from '../dom.ts';
import { countLabel } from '../format.ts';
import { crateProductsView } from './crate-products.ts';
import { uncratedProductsView } from './uncrated-products.ts';

export const CRATES_HASH = '#/crates';
const UNCRATED_HASH = `${CRATES_HASH}/none`;

function crateHash(crate: Crate): string {
  return `${CRATES_HASH}/${crate.id}`;
}

// The crates screen: the list of crates, the products of one crate
// (#/crates/3) or the products in no crate (#/crates/none).
export function cratesView(): HTMLElement {
  if (location.hash === UNCRATED_HASH) {
    return uncratedProductsView();
  }
  const id = Number(location.hash.slice(CRATES_HASH.length + 1));
  return Number.isInteger(id) && id > 0 ? crateProductsView(id) : crateListView();
}

function crateListView(): HTMLElement {
  let crates: Crate[] = [];
  let products: Product[] = [];

  const message = messageLine();
  const summary = h('p', { class: 'message' }, 'Chargement…');
  const list = h('ul', { class: 'crates' });
  const uncrated = h('p', { class: 'uncrated' });

  async function refresh(): Promise<void> {
    try {
      [crates, products] = await Promise.all([listCrates(), listProducts()]);
      render();
    } catch (error) {
      summary.textContent = '';
      message.show(errorMessage(error));
    }
  }

  function render(): void {
    summary.textContent =
      crates.length === 0
        ? 'Aucune caisse pour l’instant. Ajoutez-en une, puis cochez les produits qui y sont rangés.'
        : 'Dans l’ordre où vous les comptez. Touchez une caisse pour choisir ses produits.';
    list.replaceChildren(...crates.map(crateItem));
    const count = products.filter((product) => product.crateIds.length === 0).length;
    uncrated.replaceChildren(
      ...(crates.length === 0 || count === 0
        ? []
        : [h('a', { class: 'crate-link', href: UNCRATED_HASH }, 'Sans caisse', countBadge(count))]),
    );
  }

  function countBadge(count: number): HTMLSpanElement {
    return h('span', { class: 'badge' }, countLabel(count));
  }

  function crateItem(crate: Crate, index: number): HTMLLIElement {
    const count = products.filter((product) => product.crateIds.includes(crate.id)).length;
    return h(
      'li',
      {},
      h('a', { class: 'crate-link', href: crateHash(crate) }, crate.name, countBadge(count)),
      h(
        'div',
        { class: 'stepper' },
        moveButton(index, -1, '↑', `Monter : ${crate.name}`),
        moveButton(index, 1, '↓', `Descendre : ${crate.name}`),
      ),
    );
  }

  function moveButton(index: number, step: -1 | 1, text: string, label: string): HTMLButtonElement {
    const button = h(
      'button',
      { type: 'button', class: 'step secondary', 'aria-label': label, disabled: crates[index + step] === undefined },
      text,
    );
    button.addEventListener('click', () => void move(index, step));
    return button;
  }

  async function move(index: number, step: -1 | 1): Promise<void> {
    const ids = crates.map((crate) => crate.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) {
      return;
    }
    ids.splice(index + step, 0, moved);
    // A second tap before the answer would move from an order already changed.
    for (const button of list.querySelectorAll('button')) {
      button.disabled = true;
    }
    try {
      crates = await reorderCrates(ids);
      message.show('');
      render();
      // The rebuilt list lost the focus: give it back to the moved crate.
      const buttons = list.children[index + step]?.querySelectorAll('button');
      const same = buttons?.[step === -1 ? 0 : 1];
      (same?.disabled === true ? buttons?.[step === -1 ? 1 : 0] : same)?.focus();
    } catch (error) {
      message.show(errorMessage(error));
      await refresh();
    }
  }

  const name = h('input', {
    type: 'text',
    name: 'crate-name',
    required: true,
    maxlength: String(CRATE_NAME_MAX_LENGTH),
    autocomplete: 'off',
    autocapitalize: 'sentences',
    placeholder: 'Par exemple : Caisse 1',
  });
  const formMessage = messageLine();
  const form = h(
    'form',
    { class: 'inline-form' },
    field('Nouvelle caisse', name),
    h('button', { type: 'submit' }, 'Ajouter la caisse'),
    formMessage.element,
  );
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void whileSubmitting(form, async () => {
      try {
        const crate = await createCrate(name.value);
        form.reset();
        formMessage.show(`« ${crate.name} » ajoutée.`, 'ok');
        await refresh();
      } catch (error) {
        formMessage.show(errorMessage(error, { 400: 'Nom de caisse invalide.', 409: 'Cette caisse existe déjà.' }));
      }
    });
  });

  const view = h('section', {}, h('h2', {}, 'Caisses'), summary, message.element, list, uncrated, form);
  reloadOnReturn(view, refresh);
  void refresh();
  return view;
}
