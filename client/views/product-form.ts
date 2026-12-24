import { createCategory, createProduct, deleteProduct, errorMessage, updateProduct } from '../api.ts';
import { nameKey } from '../../shared/accounts.ts';
import {
  CATEGORY_NAME_MAX_LENGTH,
  PRODUCT_NAME_MAX_LENGTH,
  UNIT_MAX_LENGTH,
  isValidTarget,
  parseQuantity,
} from '../../shared/products.ts';
import type { Category, Crate, Product, ProductRequest } from '../../shared/types.ts';
import { field, h, messageLine, whileSubmitting } from '../dom.ts';
import { formatQuantity } from '../format.ts';
import { shopLinksEditor } from './shop-links-editor.ts';

const UNIT_SUGGESTIONS = ['paquets', 'boîtes', 'bouteilles', 'pots', 'sachets', 'rouleaux', 'pièces', 'kg', 'g', 'L'];
const NEW_CATEGORY = 'new';

export type ProductFormOptions = {
  // The categories as the screen knows them now: they may be reloaded while
  // the form is open.
  categories: () => readonly Category[];
  crates: readonly Crate[];
  onCategoryCreated: (category: Category) => void;
  close: () => void;
  // Says on the screen what was done, since the form then closes.
  notify: (text: string) => void;
  refresh: () => Promise<void>;
  meta?: Node;
  name?: string;
  // Opens on an empty shop link, ready to paste.
  addLink?: boolean;
};

function quantityInput(name: string, value: number | null, required: boolean): HTMLInputElement {
  return h('input', {
    type: 'text',
    name,
    inputmode: 'decimal',
    autocomplete: 'off',
    required,
    value: value === null ? '' : formatQuantity(value),
  });
}

// The form to add a product (product null), with an optional first name, or
// edit one, with its meta line.
export function productForm(product: Product | null, options: ProductFormOptions): HTMLFormElement {
  const { close, notify, refresh } = options;
  const name = h('input', {
    type: 'text',
    name: 'name',
    required: true,
    maxlength: String(PRODUCT_NAME_MAX_LENGTH),
    autocomplete: 'off',
    autocapitalize: 'sentences',
    value: product?.name ?? options.name ?? '',
  });
  const category = h(
    'select',
    { name: 'category' },
    h('option', { value: '' }, 'Sans catégorie'),
    ...options.categories().map((existing) =>
      h('option', { value: String(existing.id), selected: existing.id === product?.categoryId }, existing.name),
    ),
    h('option', { value: NEW_CATEGORY }, 'Nouvelle catégorie…'),
  );
  const newCategory = h('input', {
    type: 'text',
    name: 'new-category',
    maxlength: String(CATEGORY_NAME_MAX_LENGTH),
    autocomplete: 'off',
    autocapitalize: 'sentences',
  });
  const newCategoryField = field('Nom de la nouvelle catégorie', newCategory);
  newCategoryField.hidden = true;
  category.addEventListener('change', () => {
    newCategoryField.hidden = category.value !== NEW_CATEGORY;
    newCategory.required = category.value === NEW_CATEGORY;
  });
  const unitListId = `units-${product?.id ?? 'new'}`;
  const unit = h('input', {
    type: 'text',
    name: 'unit',
    maxlength: String(UNIT_MAX_LENGTH),
    autocomplete: 'off',
    list: unitListId,
    value: product?.unit ?? '',
  });
  const quantity = quantityInput('quantity', product?.quantity ?? 0, true);
  const minQuantity = quantityInput('min-quantity', product?.minQuantity ?? 1, true);
  const targetQuantity = quantityInput('target-quantity', product?.targetQuantity ?? null, false);
  const shopLinks = shopLinksEditor(product?.shopLinks ?? [], options.addLink === true);
  const crateBoxes = options.crates.map((crate) => ({
    crate,
    input: h('input', { type: 'checkbox', checked: product?.crateIds.includes(crate.id) }),
  }));
  const formMessage = messageLine();
  const cancel = h('button', { type: 'button', class: 'secondary' }, 'Annuler');
  const remove = product === null ? null : h('button', { type: 'button', class: 'danger' }, 'Supprimer');

  const form = h(
    'form',
    { class: 'inline-form product-form' },
    h('h3', {}, product === null ? 'Nouveau produit' : `Modifier « ${product.name} »`),
    options.meta ?? null,
    field('Nom', name),
    h('label', { class: 'field' }, h('span', {}, 'Catégorie'), category),
    newCategoryField,
    crateBoxes.length === 0
      ? null
      : h(
          'fieldset',
          { class: 'crates-field' },
          h('legend', {}, 'Caisses'),
          ...crateBoxes.map(({ crate, input }) => h('label', { class: 'checkbox' }, input, crate.name)),
        ),
    field('Unité', unit),
    h('datalist', { id: unitListId }, ...UNIT_SUGGESTIONS.map((suggestion) => h('option', { value: suggestion }))),
    h('p', { class: 'hint' }, 'Par exemple : paquets, boîtes, kg. Laisser vide pour compter à l’unité.'),
    h('div', { class: 'quantities' }, field('Quantité', quantity), field('Seuil minimum', minQuantity)),
    h('p', { class: 'hint' }, 'Sous le seuil minimum, le produit passe dans la liste de courses.'),
    field('Quantité cible (facultatif)', targetQuantity),
    h('p', { class: 'hint' }, 'La quantité à avoir après les courses. Sans cible, on remonte jusqu’au seuil.'),
    shopLinks.element,
    h('div', { class: 'actions' }, h('button', { type: 'submit' }, 'Enregistrer'), cancel, remove),
    formMessage.element,
  );

  cancel.addEventListener('click', close);
  remove?.addEventListener('click', () => {
    if (product === null || !window.confirm(`Supprimer « ${product.name} » du stock ?`)) {
      return;
    }
    void whileSubmitting(form, async () => {
      try {
        await deleteProduct(product.id);
        notify(`« ${product.name} » a été supprimé.`);
      } catch (error) {
        formMessage.show(errorMessage(error, { 404: 'Ce produit a déjà été supprimé.' }));
      }
    }).then(refresh);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = {
      quantity: parseQuantity(quantity.value),
      minQuantity: parseQuantity(minQuantity.value),
      targetQuantity: targetQuantity.value.trim() === '' ? null : parseQuantity(targetQuantity.value),
    };
    if (
      values.quantity === null ||
      values.minQuantity === null ||
      (targetQuantity.value.trim() !== '' && values.targetQuantity === null)
    ) {
      formMessage.show('Les quantités doivent être des nombres positifs, par exemple 2 ou 1,5.');
      return;
    }
    const { quantity: quantityValue, minQuantity: minQuantityValue, targetQuantity: targetValue } = values;
    if (!isValidTarget(minQuantityValue, targetValue)) {
      formMessage.show('La quantité cible ne peut pas être inférieure au seuil minimum.');
      return;
    }
    const shopLinksValue = shopLinks.read();
    if (shopLinksValue === null) {
      formMessage.show('Chaque lien de commande doit être une adresse web, par exemple https://lafourche.fr/…');
      return;
    }
    // An untouched quantity is not sent, so that a + or − made meanwhile on
    // another device is kept.
    const quantityChanged = product === null || quantity.value !== quantity.defaultValue;
    // Likewise, untouched crates are not sent.
    const cratesChanged = crateBoxes.some(({ input }) => input.checked !== input.defaultChecked);
    void whileSubmitting(form, async () => {
      try {
        const request: ProductRequest = {
          name: name.value,
          categoryId: await chosenCategoryId(category.value, newCategory.value, options),
          unit: unit.value,
          quantity: quantityValue,
          minQuantity: minQuantityValue,
          targetQuantity: targetValue,
          shopLinks: shopLinksValue,
          ...(cratesChanged
            ? { crateIds: crateBoxes.filter(({ input }) => input.checked).map(({ crate }) => crate.id) }
            : {}),
        };
        if (product === null) {
          const saved = await createProduct(request);
          notify(`« ${saved.name} » a été ajouté.`);
        } else {
          const { quantity: _quantity, ...fields } = request;
          await updateProduct(product.id, quantityChanged ? request : fields);
          notify(`« ${request.name.trim()} » a été modifié.`);
        }
        close();
        await refresh();
      } catch (error) {
        formMessage.show(
          errorMessage(error, {
            400: 'Vérifiez les champs du formulaire.',
            404: 'Ce produit a été supprimé entre-temps.',
          }),
        );
      }
    });
  });
  return form;
}

// The category picked in the product form, created first when it is new. A
// new name that matches an existing category reuses it.
async function chosenCategoryId(
  value: string,
  newName: string,
  options: ProductFormOptions,
): Promise<number | null> {
  if (value === '') {
    return null;
  }
  if (value !== NEW_CATEGORY) {
    return Number(value);
  }
  const existing = options.categories().find((category) => nameKey(category.name) === nameKey(newName));
  if (existing !== undefined) {
    return existing.id;
  }
  const category = await createCategory(newName);
  options.onCategoryCreated(category);
  return category.id;
}
