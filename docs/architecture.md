# Architecture technique

## Objectifs

- **TypeScript partout** : serveur, interface et tests.
- **Code en anglais** : noms, fichiers, routes, tables et commentaires. L'interface reste en français pour la famille.
- **Dépendances minimales** : on part de ce que fournissent le navigateur et Node.js, et chaque bibliothèque ajoutée doit être justifiée.
- **Partagée** : tous les membres de la famille voient et modifient le même stock.
- **Multi-appareils** : utilisable sur iPhone comme sur ordinateur, depuis un simple navigateur.

## Vue d'ensemble

Une application web classique : un petit serveur, installé sur une machine de la maison, garde les données dans un fichier SQLite et sert une interface en HTML et CSS, avec du TypeScript compilé en JavaScript pour le navigateur.

```
 iPhone (Safari) ─┐                 Machine à la maison
                  │      ┌──────────────────────────────────────┐
 Ordinateur      ─┼─────►│ Serveur Node.js ──► SQLite           │
 (navigateur)     │      │ API JSON + fichiers (garde-manger.db)│
                  │      └──────────────────────────────────────┘
   réseau local de la maison, ou VPN depuis l'extérieur
```

Sur iPhone, l'application peut être ajoutée à l'écran d'accueil (« Sur l'écran d'accueil » dans Safari). Elle s'ouvre alors en plein écran comme une application, sans passer par l'App Store.

## Choix proposés

| Sujet | Choix | Pourquoi |
|---|---|---|
| Langage | TypeScript, en mode strict | Les erreurs de types sont détectées avant l'exécution, et les types sont partagés entre serveur et interface. |
| Interface | HTML, CSS et TypeScript, sans framework | Fonctionne dans tous les navigateurs, facile à lire. Le TypeScript est compilé en JavaScript par `tsc`. |
| Mise en page | CSS responsive, pensée d'abord pour le mobile | Une seule interface pour l'iPhone et l'ordinateur. |
| Installation sur iPhone | Manifeste web (`manifest.webmanifest`) et icônes | Ajout à l'écran d'accueil et ouverture en plein écran. |
| Serveur | Node.js 24 (LTS), module intégré `node:http` | Node.js exécute directement les fichiers `.ts` (suppression des types intégrée) : pas d'étape de compilation pour le serveur. |
| Base de données | SQLite via le module intégré `node:sqlite` | Un seul fichier, rien à installer ni administrer. La base est en mode WAL : on ne la copie pas pendant que l'application écrit (voir [Fonctionnement de l'add-on](#fonctionnement-de-ladd-on)). |
| Tests | Lanceur de tests intégré `node:test`, tests écrits en TypeScript | Aucun outil supplémentaire. |
| Vérification des types | `tsc --noEmit` | Node.js retire les types sans les vérifier : `tsc` s'en charge. |
| Installation | Add-on Home Assistant, distribué par un dépôt d'add-ons | Le serveur de la maison tourne sous Home Assistant OS. Voir [Hébergement](#hébergement). |

Au démarrage, le projet n'a donc **aucune dépendance d'exécution** : seules deux dépendances de développement sont nécessaires (voir ci-dessous).

### TypeScript exécuté par Node.js

Node.js retire les annotations de type au chargement des fichiers `.ts`, sans les transformer. Cela impose quelques règles, vérifiées par l'option `erasableSyntaxOnly` de `tsc` :

- pas d'`enum`, de `namespace` ni de propriétés déclarées dans les paramètres du constructeur : on utilise des objets `as const` et des unions de chaînes ;
- les imports relatifs indiquent l'extension `.ts` (`import { computeShoppingList } from './shopping-list.ts'`) ;
- les imports de types utilisent `import type`.

## Politique de dépendances

On démarre sans aucune bibliothèque externe. Une dépendance peut être ajoutée si elle remplit ces conditions :

- elle évite d'écrire et de maintenir une quantité significative de code ;
- elle est stable, maintenue et largement utilisée ;
- elle apporte peu ou pas de dépendances indirectes.

Chaque dépendance ajoutée est notée ci-dessous, avec la raison de son ajout.

Candidates identifiées si le besoin apparaît :

| Bibliothèque | Quand l'ajouter |
|---|---|
| `better-sqlite3` | Si le module intégré `node:sqlite`, encore marqué en développement actif dans Node.js, pose problème. |
| Preact | Si l'interface devient trop complexe à mettre à jour à la main. |

Dépendances actuelles :

| Bibliothèque | Type | Raison |
|---|---|---|
| `typescript` | développement | Vérification des types et compilation du code de l'interface. Indispensable pour écrire en TypeScript. |
| `@types/node` | développement | Types des modules intégrés de Node.js. |

Aucune dépendance d'exécution.

## Utilisateurs et sécurité

Une gestion d'utilisateurs basique : chaque membre de la famille a son propre compte.

- **Compte** : un nom d'utilisateur et un mot de passe.
- **Premier lancement** : l'application demande de créer le premier compte, qui devient **administrateur**.
- **Administrateur** : il crée les comptes des autres membres, peut réinitialiser leur mot de passe et supprimer un compte. Pas d'inscription libre.
- **Membre** : il utilise l'application et peut changer son propre mot de passe.
- Tous les comptes voient et modifient le même stock.
- Chaque produit garde **qui l'a modifié en dernier** et quand, et l'historique de ses modifications (voir [Historique des produits](#historique-des-produits)).
- Les noms sont comparés sans tenir compte des majuscules, lettres accentuées comprises : « Léa » et « LÉA » sont le même compte.
- Les mots de passe font au moins 8 caractères. Ils sont stockés hachés avec `scrypt` (module intégré `node:crypto`, sel aléatoire, paramètres enregistrés avec chaque empreinte pour pouvoir les renforcer plus tard), jamais en clair.
- Une fois connecté, l'appareil garde une session (cookie `HttpOnly`, `SameSite=Strict`) pour ne pas redemander le mot de passe à chaque fois. La session dure 90 jours et se prolonge toute seule quand l'appareil s'en sert : un téléphone utilisé chaque semaine reste connecté.
- Les sessions sont stockées en base et peuvent être révoquées. La base ne contient qu'une empreinte (SHA-256) de chaque jeton : la lire ne permet pas d'ouvrir une session.
- Changer son mot de passe déconnecte ses autres appareils. Une réinitialisation par l'administrateur, ou la suppression du compte, déconnecte tous les appareils du compte.
- L'administrateur ne peut pas supprimer son propre compte : il reste toujours au moins un administrateur.
- Les requêtes de l'API qui envoient des données doivent les déclarer en JSON (`Content-Type: application/json`), sinon elles sont refusées (415). Avec `SameSite=Strict`, cela empêche un autre site d'agir sur l'application avec la session d'un membre de la famille.
- À la maison, l'application est servie en HTTP simple : le cookie ne peut pas être marqué `Secure`. Il l'est automatiquement quand un proxy HTTPS place devant l'application l'en-tête `X-Forwarded-Proto: https`.
- Derrière l'ingress de Home Assistant, le cookie est limité au préfixe de l'add-on, donné par l'en-tête `X-Ingress-Path` : il n'est pas envoyé au reste de Home Assistant. Une valeur qui n'est pas un simple chemin est ignorée.
- Pas de récupération de mot de passe par e-mail : l'administrateur le réinitialise.

## Utilisation à plusieurs

- Les modifications de quantité sont envoyées comme des **variations** (« +1 », « −1 ») plutôt que comme une valeur absolue. Si deux personnes retirent un paquet en même temps, les deux retraits sont bien comptés.
- La quantité en stock n'est jamais négative. Le bouton `−` est désactivé à 0, et si deux personnes retirent le dernier paquet en même temps, le serveur s'arrête à 0 au lieu de refuser la variation.
- Modifier la fiche d'un produit sans toucher à sa quantité n'envoie pas la quantité : un `+` ou un `−` fait entre-temps sur un autre appareil n'est pas écrasé.
- Les quantités acceptent les décimales (par exemple 1,5 kg), arrondies à trois chiffres après la virgule.
- L'interface recharge les données quand on revient sur l'application et après chaque modification. Pas de temps réel dans la première version.

## Modèle de données

Les noms des tables et colonnes sont en anglais, en `snake_case`.

```
users                     comptes de la famille
  id, name, name_key (nom en minuscules, unique), password_hash, is_admin (booléen), created_at

sessions                  sessions de connexion
  id (jeton aléatoire), user_id, expires_at

categories                catégories de produits
  id, name, name_key (nom en minuscules, unique), position (ordre d'affichage)

products                  produits suivis en stock
  id, name, category_id, unit,
  quantity, wanted_quantity (quantité voulue après les courses),
  min_quantity et target_quantity (seuil et cible d'avant la version 2.0.0, gardés mais plus utilisés),
  updated_by (user_id), updated_at

extra_items               articles ponctuels ajoutés à la main à la liste de courses
  id, name, checked (coché, jusqu'à la validation des achats)

shop_links                liens de commande en ligne d'un produit, un par référence
  id, product_id (supprimé avec le produit), position, label (nom de la référence), url

crates                    caisses où les produits sont rangés à la maison
  id, name, name_key (nom en minuscules, unique), position (ordre de comptage)

product_crates            caisses de chaque produit, plusieurs possibles
  product_id, crate_id (la ligne disparaît avec le produit ou la caisse)

inventories               inventaires, un seul ouvert à la fois
  id, started_at, applied_at (dernière mise à jour du stock), closed_at,
  pending (des comptes ont changé depuis)

inventory_counts          ce qu'il reste d'un produit dans une caisse
  inventory_id, product_id, crate_id (vide : sans caisse), quantity

inventory_done_crates     caisses marquées comme faites
  inventory_id, crate_id (vide : sans caisse)

inventory_batches         envois déjà comptés, pour ne pas les compter deux fois
  id (choisi par l'appareil), inventory_id

shopping_checks           produits cochés dans la liste de courses, jusqu'à la validation
  product_id (supprimé avec le produit), quantity (quantité achetée)

product_events            historique des modifications des produits
  id, product_id (sans clé étrangère), product_name, user_id, user_name,
  kind ('created', 'adjusted', 'counted', 'purchased', 'edited', 'deleted'),
  quantity_before, quantity_after (vides si la quantité n'a pas changé),
  changes (JSON : champs de la fiche changés, avant et après), created_at
```

La liste de courses n'est **pas stockée** : elle est calculée à partir des produits dont `quantity < wanted_quantity` et des produits cochés, à laquelle s'ajoutent les articles ponctuels. Quantité à acheter = `wanted_quantity − quantity`. Le calcul est dans `server/shopping-list.ts`, sans HTTP ni SQLite.

**Commande en ligne guidée.** L'écran `#/shopping-list/order` montre un produit à la fois, avec sa quantité et ses liens. « Ajouté » le coche dans la liste (la même coche que dans l'écran Courses, donc partagée et gardée par le serveur) et passe au suivant. L'ordre est celui de la liste, les produits sans lien en dernier (`shared/online-order.ts`). La position et les produits indisponibles sont gardés sur l'appareil (`localStorage`) : le téléphone peut recharger l'application pendant que le site marchand est ouvert. Le nom et l'adresse du panier de La Fourche sont dans `KNOWN_SHOPS` ; pour un autre site, l'écran affiche son nom de domaine et pas de lien vers le panier.

**Liens de commande.** Chaque lien de commande d'un produit (table `shop_links`, jusqu'à 10 par produit) ouvre sa fiche sur le site marchand ; l'ajout au panier reste fait par la personne. L'application n'automatise pas le site marchand : La Fourche, par exemple, n'a pas d'API publique, et remplir le panier à sa place demanderait de stocker le mot de passe du compte, d'imiter le site (ce que les conditions d'utilisation des sites marchands interdisent en général) et casserait à chaque changement du site. Seuls les liens `http` et `https` sont acceptés (`parseShopUrl` dans `shared/products.ts`) : un lien `javascript:` exécuterait du code en le touchant.

### Caisses

- Une caisse est un endroit où des produits sont rangés à la maison. Un produit peut être dans plusieurs caisses, ou dans aucune. Il garde aussi sa catégorie, qui regroupe la liste de courses.
- Supprimer une caisse ne supprime jamais ses produits : ils restent en stock, sans cette caisse.
- L'écran d'une caisse envoie les produits ajoutés et retirés, pas la liste complète : deux personnes qui rangent la même caisse en même temps ne s'effacent pas. De même, la fiche d'un produit n'envoie ses caisses que si elles ont été changées.
- Ranger un produit n'est pas enregistré dans son historique : ni sa quantité ni sa fiche ne changent.

### Inventaire

Avant les courses, la famille compte ce qu'il reste, caisse par caisse.

- Un inventaire part de 0 pour tous les produits. Chaque toucher ajoute 1, un appui long remet la case à 0.
- Un inventaire est un **brouillon** : le stock et la liste de courses ne changent qu'au moment de voir la liste. Le total de chaque produit, toutes caisses confondues, devient alors sa quantité en stock, en une seule transaction. Un produit que personne n'a compté vaut 0 ; l'écran Courses nomme les caisses pas encore faites.
- On peut revenir corriger et refaire la liste tant qu'aucun achat de produit n'est validé. La première validation clôt l'inventaire : l'appliquer à nouveau effacerait l'achat.
- On ne commence pas d'inventaire tant que des produits sont cochés dans la liste de courses : leur achat pourrait être compté deux fois.
- **À plusieurs** : les touchers sont envoyés comme des ajouts et s'additionnent. L'écran relit les comptes toutes les 10 secondes. Chaque envoi porte le numéro de l'inventaire : un toucher tardif ne compte pas dans le suivant (409).
- **Réseau** : les touchers rapides partent groupés. Un envoi garde le même identifiant jusqu'à la réponse du serveur, qui ne le compte qu'une fois même s'il le reçoit deux fois. Sans réseau, les touchers restent en mémoire et sont renvoyés ; ils sont perdus si l'application est fermée avant.
- Seules comptent les caisses où le produit est rangé au moment du calcul. Supprimer une caisse supprime ses comptes.
- Les règles sont dans `shared/inventory.ts`, sans HTTP ni SQLite.

### Courses

- Les articles cochés et les quantités réellement achetées sont **enregistrés sur le serveur** dès qu'on les touche, et partagés par toute la famille jusqu'à la validation. On peut donc cocher en passant la commande d'un drive, puis valider à la livraison, depuis un autre téléphone ou un autre jour. L'écran recharge la liste quand il redevient visible, ce qui montre les coches faites ailleurs.
- Un produit coché reste dans la liste jusqu'à la validation, même s'il n'en manque plus entre-temps (quelqu'un en a trouvé à la maison) : il a été commandé ou mis dans le panier, son achat doit être enregistré. Décoché, il quitte la liste s'il n'en manque plus.
- Valider envoie en une fois les quantités achetées et les articles ponctuels cochés. Les quantités s'ajoutent au stock du moment, comme un `+` : un changement fait à la maison pendant les courses est conservé. Les coches des produits validés et les articles ponctuels validés sont retirés. Tout est enregistré dans une seule transaction.
- Un produit ou un article ponctuel supprimé entre-temps est ignoré à la validation ; la coche d'un produit supprimé disparaît avec lui.
- Jusqu'à la version 1.5.1, les coches restaient sur l'appareil (`localStorage`). À la première ouverture de l'écran Courses avec une version plus récente, celles qui y restent sont envoyées au serveur, puis effacées de l'appareil.
- La quantité achetée est proposée par défaut et se modifie avant de valider (par exemple un lot de six au lieu de quatre paquets).

### Historique des produits

- Chaque modification réelle d'un produit enregistre un événement : création, `+` ou `−`, inventaire, achat validé, fiche modifiée, suppression. Il garde l'auteur, l'heure, la quantité avant et après, et les champs de la fiche changés. Rien n'est enregistré si rien ne change (un `−` à 0, une fiche enregistrée sans modification).
- L'événement est écrit dans la même transaction que la modification : l'un n'existe pas sans l'autre.
- Les noms (produit, auteur, catégorie) sont copiés au moment de l'événement : supprimer un compte ou renommer une catégorie ne réécrit pas le passé.
- L'historique d'un produit supprimé est gardé. Un identifiant de produit n'est donc jamais réutilisé : un nouveau produit prend un identifiant plus grand que tous ceux des produits et de l'historique.
- L'historique est gardé sans limite (quelques Mo par an). Il commence avec la version 1.3.0 : les modifications plus anciennes ne sont pas connues.
- En base, chaque appui sur `+` ou `−` est un événement ; l'écran regroupe ceux d'une même personne, dans le même sens et à moins de 5 minutes d'intervalle (« −3 (3 fois) »).
- La conception et ses choix sont dans [conception/historique-produits.md](conception/historique-produits.md).

### Migrations

Le schéma est créé et mis à jour au démarrage par `server/database.ts`. Chaque migration est un script SQL qui fait passer le schéma de la version N à N + 1 ; la version courante est enregistrée dans la base (`PRAGMA user_version`). Chaque migration s'exécute dans une transaction : en cas d'erreur, la base reste dans sa version précédente. Une migration déjà publiée n'est jamais modifiée : on en ajoute une nouvelle à la suite.

Les tables sont déclarées `STRICT` (SQLite vérifie le type de chaque valeur) et les clés étrangères sont activées (`PRAGMA foreign_keys = ON`). Les dates sont stockées en texte au format ISO 8601 (UTC), les booléens en entiers `0` ou `1`.

## API

| Méthode | Chemin | Rôle |
|---|---|---|
| `GET` | `/api/health` | Vérifier que le serveur répond et connaître la version de l'application, affichée en pied de page (sans connexion) |
| `GET` | `/api/session` | Savoir qui est connecté sur l'appareil et si le premier compte reste à créer (sans connexion) |
| `POST` | `/api/setup` | Créer le premier compte administrateur, uniquement si aucun compte n'existe (sans connexion) |
| `POST` | `/api/login` | Se connecter avec son nom et son mot de passe (sans connexion) |
| `POST` | `/api/logout` | Se déconnecter (sans connexion, pour qu'un appareil à la session expirée puisse effacer son cookie) |
| `PUT` | `/api/me/password` | Changer son mot de passe |
| `GET` / `POST` | `/api/users` | Lister ou créer des comptes (administrateur) |
| `PUT` / `DELETE` | `/api/users/:id` | Réinitialiser le mot de passe ou supprimer un compte (administrateur) |
| `GET` | `/api/products` | Lister les produits |
| `POST` | `/api/products` | Ajouter un produit |
| `PUT` | `/api/products/:id` | Modifier un produit |
| `DELETE` | `/api/products/:id` | Supprimer un produit |
| `POST` | `/api/products/:id/adjust` | Ajuster la quantité (`{ "delta": -1 }`) |
| `GET` | `/api/products/frequent` | Produits les plus utilisés : ajustés avec `+` ou `−` au moins deux fois dans les 30 derniers jours, les 15 premiers, du plus ajusté au moins ajusté : `{ "productIds": [3, 12] }` |
| `GET` | `/api/products/:id/history` | Historique du produit, 50 événements à la fois, du plus récent au plus ancien (`?before=<id>` pour les suivants) : `{ "events": [...], "hasMore": true }`. Fonctionne aussi pour un produit supprimé |
| `GET` | `/api/shopping-list` | Obtenir la liste de courses calculée |
| `PUT` | `/api/shopping-list/checks/:productId` | Cocher un produit, ou changer sa quantité achetée (`{ "quantity": 6 }`) |
| `DELETE` | `/api/shopping-list/checks/:productId` | Décocher un produit (sans erreur s'il ne l'était pas) |
| `POST` | `/api/shopping-list/purchases` | Valider des achats (`{ "purchases": [{ "productId": 1, "quantity": 3 }], "extraItemIds": [2] }`) : ajoute les quantités au stock, retire les coches de ces produits et les articles ponctuels, et renvoie la nouvelle liste |
| `POST` | `/api/extra-items` | Ajouter un article ponctuel (`{ "name": "Bougies" }`) |
| `DELETE` | `/api/extra-items/:id` | Retirer un article ponctuel |
| `PUT` / `DELETE` | `/api/extra-items/:id/check` | Cocher ou décocher un article ponctuel |
| `GET` / `POST` | `/api/categories` | Lister ou ajouter des catégories |
| `PUT` | `/api/categories/:id` | Renommer une catégorie (`{ "name": "Épicerie salée" }`) ; 409 si une autre catégorie porte déjà ce nom |
| `GET` / `POST` | `/api/crates` | Lister les caisses dans l'ordre de comptage, ou en ajouter une |
| `PUT` | `/api/crates/order` | Changer l'ordre des caisses (`{ "crateIds": [2, 1, 3] }`) ; une caisse absente de la liste passe à la fin |
| `PUT` / `DELETE` | `/api/crates/:id` | Renommer une caisse (409 si une autre porte déjà ce nom) ou la supprimer |
| `PUT` | `/api/crates/:id/products` | Ranger des produits dans la caisse ou les en retirer (`{ "add": [1, 4], "remove": [2] }`) |
| `GET` | `/api/inventory` | Inventaire ouvert, ou `null`, et nombre de produits cochés dans la liste de courses |
| `POST` | `/api/inventory` | Commencer un inventaire (`{ "replaces": null }`, ou le numéro de l'inventaire ouvert à remplacer) ; 409 si un autre est ouvert ou si des produits sont cochés |
| `POST` | `/api/inventory/counts` | Envoyer des touchers (`{ "inventoryId": 4, "batchId": "…", "changes": [{ "productId": 1, "crateId": 2, "reset": false, "taps": 3 }] }`) |
| `POST` | `/api/inventory/done-crates` | Marquer une caisse comme faite (`{ "inventoryId": 4, "crateId": 2 }`, `null` pour « Sans caisse ») |
| `POST` | `/api/inventory/apply` | Remplacer le stock par les totaux comptés (`{ "inventoryId": 4 }`) |

Toutes les routes exigent une session valide, sauf celles marquées « sans connexion » : sinon le serveur répond 401. Les routes des comptes (`/api/users`) sont réservées aux administrateurs (403 pour les autres). Chaque route déclare son niveau d'accès (`access` dans `server/router.ts` : `public`, `user` par défaut, ou `admin`), et le serveur le vérifie avant d'appeler la route.

Les messages d'erreur de l'API sont en anglais ; l'interface affiche ses propres messages en français selon le code de réponse.

## Organisation du code

```
server/                 exécuté directement par Node.js
  index.ts              démarrage : configuration, base de données, écoute HTTP
  server.ts             serveur HTTP : API, fichiers statiques et gestion des erreurs
  router.ts             routage des requêtes de l'API (chemins avec paramètres `:id`)
  routes.ts             liste des routes de l'API
  http.ts               lecture du JSON reçu, réponses JSON, erreurs HTTP
  static.ts             service des fichiers de public/
  database.ts           accès à SQLite, création des tables, migrations et transactions
  shopping-list.ts      calcul de la liste de courses (logique métier)
  auth.ts               mots de passe, sessions et cookie de session
  users.ts              lecture et écriture des comptes en base
  account-routes.ts     routes de l'API pour la connexion et les comptes
  products.ts           lecture et écriture des produits et catégories en base
  product-routes.ts     routes de l'API pour les produits et catégories
  crates.ts             lecture et écriture des caisses et de leurs produits en base
  crate-routes.ts       routes de l'API pour les caisses
  inventory.ts          lecture et écriture des inventaires en base, application au stock
  inventory-routes.ts   routes de l'API pour l'inventaire
  product-history.ts    lecture et écriture de l'historique des produits en base
  extra-items.ts        lecture et écriture des articles ponctuels en base
  shopping-checks.ts    lecture et écriture des produits cochés en base
  shopping-list-routes.ts  routes de l'API pour la liste de courses et les achats
client/                 compilé par tsc vers public/js/client/
  app.ts                point d'entrée de l'interface
  api.ts                appels à l'API
  inventory-sync.ts     envoi et relecture des comptes de l'inventaire, reprise après une coupure
  order-progress.ts     avancement de la commande guidée, gardé sur l'appareil
  dom.ts                petites fonctions pour construire l'interface
  format.ts             formats français des quantités, heures et jours
  views/                écrans (installation, connexion, compte, comptes, stock, historique d'un produit, caisses, inventaire, courses, commande guidée)
                        et parties d'écran (formulaire de produit, liens de commande, catégories, filtres)
shared/
  types.ts              types partagés entre serveur et interface
  accounts.ts           règles des comptes (longueur du nom et du mot de passe), communes aux deux
  products.ts           règles du stock (validation, variations de quantité, regroupement, recherche)
  inventory.ts          règles de l'inventaire (caisses à compter, totaux, touchers groupés)
  online-order.ts       règles de la commande guidée (ordre des produits, sites connus)
  product-history.ts    règles de l'historique (ce qui est enregistré, regroupement des + et −, validation)
public/                 servi tel quel par le serveur
  index.html
  style.css
  manifest.webmanifest  manifeste pour l'ajout à l'écran d'accueil
  apple-touch-icon.png, icon-192.png, icon-512.png
  js/                   généré par la compilation, non versionné
scripts/
  dev.ts                mode développement (compilation et serveur en continu)
  check-version.ts      cohérence des versions (package.json, config.yaml, journal, étiquette)
  local-addon.ts        préparation de l'add-on local dans dist/garde-manger/
tests/
  *.test.ts
home-assistant/         add-on Home Assistant (étape 5)
  garde-manger/
    config.yaml         description de l'add-on : version, architectures, ingress, port, image
    DOCS.md             documentation affichée dans Home Assistant
    CHANGELOG.md        journal des versions
    icon.png
repository.yaml         description du dépôt d'add-ons pour Home Assistant
Dockerfile              image de l'add-on : Node.js 24, interface déjà compilée, serveur
.github/workflows/
  ci.yml                vérification des types, compilation et tests
  release.yml           publication de l'image sur ghcr.io (lancée à la main, ou par une étiquette vX.Y.Z)
tsconfig.json           configuration du serveur, des tests et du code partagé
tsconfig.client.json    configuration de l'interface (sortie vers public/js/)
package.json
```

La compilation de l'interface conserve l'arborescence : `client/app.ts` devient `public/js/client/app.js` et `shared/types.ts` devient `public/js/shared/types.js`. Les extensions `.ts` des imports sont réécrites en `.js` (option `rewriteRelativeImportExtensions`).

La logique métier (calcul de la liste de courses, variations de quantité) est isolée pour être testée sans lancer le serveur.

## Hébergement

Le serveur tourne sur **la machine de la maison**, allumée en permanence, qui fait tourner **Home Assistant OS**. Ce système ne permet pas d'installer Node.js ni un service `systemd` directement : les applications y tournent sous forme d'**add-ons**, des conteneurs gérés par Home Assistant.

### Dépôt d'add-ons

L'application est empaquetée en **add-on**, et le dépôt GitHub sert aussi de **dépôt d'add-ons** :

- dans Home Assistant, Paramètres > Modules complémentaires > Boutique > menu ⋮ > Dépôts, on ajoute `https://github.com/tmarignier/garde-manger` ;
- l'add-on « Garde-manger » apparaît dans la boutique : installation, démarrage automatique, journaux et mises à jour se font depuis l'interface ;
- l'image du conteneur est construite par l'intégration continue et publiée sur `ghcr.io` pour `amd64` et `aarch64` (`ghcr.io/tmarignier/{arch}-garde-manger`) : le serveur la télécharge au lieu de la compiler.

L'image ne contient que Node.js et les fichiers de l'application : l'interface est compilée avant la construction (`npm run build`), et aucune commande n'est exécutée dans l'image. Elle se construit donc pour `aarch64` sans émulation.

Home Assistant télécharge le dépôt sans identifiants : il doit être **public**, comme les images. Pour essayer une version non publiée, l'add-on s'installe en **add-on local** : `npm run addon:local` prépare le dossier `dist/garde-manger/`, qu'on copie dans le dossier `/addons` du serveur (partage Samba ou SSH) ; Home Assistant le construit sur place, et il se met à jour à la main (voir [Publier une version](publication.md#tester-une-version-de-développement)).

### Versions

Une version est publiée par le workflow « Release », lancé à la main sur `main` : il publie l'image puis crée l'étiquette Git `vX.Y.Z` et la release GitHub, dont les notes reprennent l'entrée du journal des versions. Envoyer soi-même l'étiquette lance aussi la publication. La même version figure dans `package.json`, dans `config.yaml` et en tête du journal des versions (`CHANGELOG.md`) : un test le vérifie, et la publication refuse une étiquette qui ne correspond pas. Home Assistant propose la mise à jour dès que la version de `config.yaml` change sur `main` : la publication est donc lancée juste après la fusion du commit qui change la version.

### Fonctionnement de l'add-on

- **Démarrage automatique** : Home Assistant démarre l'add-on avec le serveur et le relance s'il s'arrête (option « Chien de garde »).
- **Données** : la base est dans le dossier persistant de l'add-on (`DATABASE_PATH=/data/garde-manger.db`), conservé lors des mises à jour.
- **Ingress** : l'application s'ouvre dans le menu latéral de Home Assistant, sans port à ouvrir, derrière la connexion de Home Assistant. L'ingress sert l'application sous un préfixe (`/api/hassio_ingress/<jeton>/`) : l'interface utilise donc des chemins relatifs (`api/...`, `style.css`), et le cookie de session est limité à ce préfixe (en-tête `X-Ingress-Path`).
- **Affichage dans Home Assistant** : la page sait qu'elle est dans le cadre de Home Assistant (`window.self !== window.top`). Elle masque alors son titre, que la barre de Home Assistant affiche déjà, et ignore la zone de l'encoche en haut. Elle demande aussi à gérer elle-même les marges de l'écran (message `home-assistant/subscribe-properties` avec `handleSafeArea`, dans `client/home-assistant.ts`) : Home Assistant étend alors le cadre jusqu'en bas de l'écran et envoie la hauteur de la barre d'accueil de l'iPhone, que la page garde libre (`--inset-bottom`). Une version de Home Assistant qui ignore ce message garde sa propre marge.
- **Port direct** : l'add-on expose aussi le port `3000` sur le réseau local (par exemple `http://homeassistant.local:3000`), pour ajouter l'application à l'écran d'accueil de l'iPhone sans passer par l'application Home Assistant. Les comptes de l'application restent nécessaires dans les deux cas.
- **Sauvegarde** : le dossier `/data` est inclus dans les sauvegardes de Home Assistant, qu'on peut envoyer vers un autre support (NAS, cloud). La base étant en mode WAL, copier ses fichiers pendant une écriture pourrait sauvegarder une base incohérente. L'add-on est donc **arrêté pendant la sauvegarde** (`backup: cold`) : à l'arrêt, le serveur ferme la base, SQLite reporte le journal WAL dans le fichier principal, et la sauvegarde copie une base complète et fermée. L'application est indisponible quelques secondes, puis Home Assistant la redémarre.
  - Une sauvegarde à chaud (`backup_pre` qui ferait une copie avec `VACUUM INTO`) a été écartée : Home Assistant ne lance pas cette commande quand l'add-on est arrêté, et la restauration devrait choisir entre la base et sa copie. Pour une application familiale, quelques secondes d'arrêt pendant la sauvegarde nocturne ne gênent pas.

### Accès

- **À la maison** : depuis le réseau Wi-Fi, par Home Assistant ou par le port direct. Il faut donner au serveur une adresse fixe sur le réseau local, via la box.
- **Hors de la maison** (pour consulter la liste au magasin) : la solution recommandée est un **VPN**, avec l'add-on Tailscale de Home Assistant et l'application Tailscale sur les téléphones. L'application reste invisible depuis Internet, sans ouvrir de port sur la box. Si Home Assistant est déjà accessible de l'extérieur (Home Assistant Cloud par exemple), l'ingress permet aussi d'y accéder par l'application Home Assistant.

L'accès depuis Internet sans VPN (ouverture de port et HTTPS) est déconseillé : il expose l'application et demande plus de maintenance.
