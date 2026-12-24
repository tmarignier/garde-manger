# Conventions du projet garde-manger

Application web familiale de gestion des stocks d'épicerie. Avant de coder, lire [docs/architecture.md](docs/architecture.md) et l'étape en cours du [plan](docs/plan.md).

## Environnement

- **Node.js 24** (LTS). La version est fixée dans `.nvmrc` et dans `engines` du `package.json`.
- **TypeScript** partout, en mode `strict`. Node.js exécute directement les fichiers `.ts` du serveur et des tests ; seul le code de `client/` est compilé, vers `public/js/`.
- Dépendances : uniquement `typescript` et `@types/node` en développement. Toute nouvelle dépendance suit la [politique de dépendances](docs/architecture.md#politique-de-dépendances) et est ajoutée au tableau de ce document, dans la même pull request.

## Commandes

| Commande | Rôle |
|---|---|
| `npm install` | Installer les dépendances de développement |
| `npm run dev` | Compiler l'interface en continu et lancer le serveur avec rechargement automatique (`node --watch`) |
| `npm run build` | Compiler l'interface vers `public/js/` |
| `npm start` | Compiler l'interface puis lancer le serveur |
| `npm test` | Lancer les tests (`node --test`) |
| `npm run typecheck` | Vérifier les types du serveur et de l'interface (`tsc --noEmit`) |
| `npm run addon:local` | Préparer l'add-on Home Assistant local dans `dist/garde-manger/` |

Avant chaque commit : `npm run typecheck` et `npm test` doivent passer. L'intégration continue (GitHub Actions, `.github/workflows/ci.yml`) les relance, avec la compilation de l'interface, sur chaque pull request et sur `main`.

## Configuration

- Variables d'environnement : `PORT` (défaut `3000`), `DATABASE_PATH` (défaut `./data/garde-manger.db`) et `DEV_USER` (développement sans Home Assistant : nom de l'utilisateur, accès limité à l'ordinateur ; `npm run dev` le met à « Dev »).
- Les dossiers `data/`, `public/js/` et `dist/` ne sont pas versionnés.
- L'interface utilise des chemins relatifs (`api/...`, jamais `/api/...`) pour fonctionner derrière l'ingress de Home Assistant.

## Versions

Une nouvelle version de l'add-on change, dans la même pull request, la version de `package.json` (et `package-lock.json`), de `home-assistant/garde-manger/config.yaml` et ajoute son entrée en tête de `home-assistant/garde-manger/CHANGELOG.md`. Après la fusion, le workflow « Release » lancé à la main sur `main` (`.github/workflows/release.yml`) publie l'image puis crée l'étiquette `vX.Y.Z` et la release GitHub, avec l'entrée du journal des versions ; une étiquette envoyée à la main publie aussi.

## TypeScript

- Options clés de `tsconfig.json` : `strict`, `noUncheckedIndexedAccess`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `allowImportingTsExtensions`, `module: nodenext`.
- Pas d'`enum`, de `namespace` ni de propriétés de paramètres de constructeur : utiliser des unions de chaînes et des objets `as const`.
- Imports relatifs avec l'extension `.ts`. Imports de types avec `import type`.
- Pas de `any`. Les données venant de l'extérieur (corps de requête, lignes SQLite) sont typées `unknown` puis validées.
- Les types partagés entre serveur et interface vivent dans `shared/types.ts`.
- Modules ES uniquement (`"type": "module"`).

## Langue

- **Le code est en anglais** : noms de variables, fonctions, types, fichiers, routes de l'API, tables et colonnes, commentaires, messages d'erreur internes et logs.
- **L'interface est en français** : tous les textes affichés à la famille.
- **La documentation (`docs/`, ce fichier) est en français.**

Vocabulaire du domaine, à utiliser partout pour rester cohérent :

| Français | Anglais |
|---|---|
| produit | `product` |
| catégorie | `category` |
| caisse (où des produits sont rangés) | `crate` |
| quantité | `quantity` |
| quantité voulue | `wantedQuantity` |
| inventaire | `inventory` |
| unité | `unit` |
| variation de quantité (achat) | `adjustment` (`delta`) |
| liste de courses | `shoppingList` |
| article ponctuel | `extraItem` |
| achat | `purchase` |
| utilisateur | `user` |

## Style de code

- Indentation de 2 espaces, guillemets simples, points-virgules.
- `camelCase` pour les variables et fonctions (`computeShoppingList`), `PascalCase` pour les types (`Product`), `kebab-case` pour les fichiers (`shopping-list.ts`). Tables et colonnes SQLite en `snake_case` (`min_quantity`).
- Fonctions courtes et pures dès que possible. La logique métier (calcul de la liste de courses, variations de quantité) ne dépend ni de HTTP ni de SQLite, pour être testée seule.
- Commentaires en anglais, seulement quand le code ne suffit pas à expliquer le pourquoi.
- Requêtes SQL toujours paramétrées, jamais construites par concaténation.

## Tests

- Fichiers `tests/*.test.ts`, avec `node:test` et `node:assert/strict`.
- Logique métier : tests unitaires.
- API : tests qui démarrent le serveur sur un port libre avec une base SQLite en mémoire (`:memory:`).
- Chaque correction de bug commence par un test qui le reproduit.

## Git

- Une branche et une pull request par étape du plan ou par fonctionnalité.
- Messages de commit en anglais, à l'impératif (« Add shopping list computation »).
- La documentation est mise à jour dans la même pull request que le code qu'elle décrit.
