import { createCategory, errorMessage, renameCategory } from '../api.ts';
import { CATEGORY_NAME_MAX_LENGTH } from '../../shared/products.ts';
import type { Category } from '../../shared/types.ts';
import { field, h, messageLine, whileSubmitting } from '../dom.ts';

export type CategoryManager = {
  element: HTMLElement;
  update: (categories: readonly Category[]) => void;
};

// The foldable section to add and rename categories. `onChange` reloads the
// screen after a change.
export function categoryManager(onChange: () => Promise<void>): CategoryManager {
  const categoryList = h('ul', { class: 'category-list' });
  const categoryName = h('input', {
    type: 'text',
    name: 'category-name',
    required: true,
    maxlength: String(CATEGORY_NAME_MAX_LENGTH),
    autocomplete: 'off',
    autocapitalize: 'sentences',
  });
  const categoryMessage = messageLine();
  const categoryForm = h(
    'form',
    { class: 'inline-form' },
    field('Nouvelle catégorie', categoryName),
    h('button', { type: 'submit' }, 'Ajouter la catégorie'),
    categoryMessage.element,
  );
  categoryForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void whileSubmitting(categoryForm, async () => {
      try {
        const category = await createCategory(categoryName.value);
        categoryForm.reset();
        categoryMessage.show(`Catégorie « ${category.name} » ajoutée.`, 'ok');
        await onChange();
      } catch (error) {
        categoryMessage.show(
          errorMessage(error, { 400: 'Nom de catégorie invalide.', 409: 'Cette catégorie existe déjà.' }),
        );
      }
    });
  });

  // A category of the list, with a button that opens the form to rename it.
  function categoryItem(category: Category): HTMLLIElement {
    const renameButton = h(
      'button',
      { type: 'button', class: 'link', 'aria-label': `Renommer la catégorie ${category.name}` },
      'Renommer',
    );
    const row = h('div', { class: 'category-row' }, h('span', {}, category.name), renameButton);
    const item = h('li', {}, row);
    renameButton.addEventListener('click', () => {
      const form = renameForm(category, () => form.replaceWith(row));
      row.replaceWith(form);
      form.querySelector('input')?.select();
    });
    return item;
  }

  function renameForm(category: Category, close: () => void): HTMLFormElement {
    const name = h('input', {
      type: 'text',
      name: 'category-name',
      required: true,
      maxlength: String(CATEGORY_NAME_MAX_LENGTH),
      autocomplete: 'off',
      autocapitalize: 'sentences',
      value: category.name,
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
    cancel.addEventListener('click', close);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void whileSubmitting(form, async () => {
        try {
          const renamed = await renameCategory(category.id, name.value);
          categoryMessage.show(`Catégorie « ${category.name} » renommée en « ${renamed.name} ».`, 'ok');
          await onChange();
        } catch (error) {
          formMessage.show(
            errorMessage(error, {
              400: 'Nom de catégorie invalide.',
              404: 'Cette catégorie a été supprimée entre-temps.',
              409: 'Une autre catégorie porte déjà ce nom.',
            }),
          );
        }
      });
    });
    return form;
  }

  return {
    element: h(
      'details',
      { class: 'categories' },
      h('summary', {}, 'Catégories'),
      categoryList,
      categoryForm,
    ),
    update(categories) {
      categoryList.replaceChildren(...categories.map(categoryItem));
    },
  };
}
