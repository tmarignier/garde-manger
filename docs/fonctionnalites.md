# Fonctionnalités

## Première version

### 0. Comptes de la famille

- Chaque membre de la famille a son compte (nom et mot de passe).
- Le premier compte créé est administrateur et crée les comptes des autres membres.
- Chacun peut changer son mot de passe ; l'administrateur peut le réinitialiser.
- Tous les membres partagent le même stock et voient les modifications des autres, avec le nom de la dernière personne qui a modifié chaque produit.
- Utilisable sur iPhone (avec ajout possible à l'écran d'accueil) et sur ordinateur.

### 1. Gérer la liste des produits en stock

- Ajouter un produit : nom, catégorie (ex. épicerie salée, épicerie sucrée, boissons, hygiène), unité (paquet, boîte, bouteille, kg…).
- Modifier ou supprimer un produit, y compris changer sa catégorie.
- Renommer une catégorie : le nouveau nom s'applique à tous ses produits.
- Consulter la liste des produits, regroupés par catégorie, une ligne par produit. La recherche par nom et les filtres restent en haut de l'écran pendant qu'on fait défiler la liste ; ils sont conservés quand on passe par la liste de courses.
- Filtrer d'un toucher : les produits fréquents, ceux à racheter (il en manque), ceux en rupture (quantité 0), ceux sans lien de commande en ligne, ou une catégorie.
- La pastille « Fréquents » montre, sans recherche, les produits que la famille ajuste le plus avec `+` et `−` : au moins deux fois dans les 30 derniers jours, 15 au plus. Elle se remplit à l'usage et n'apparaît qu'une fois qu'il y en a.
- La pastille « Sans lien » apparaît dès qu'au moins un produit a un lien de commande : elle liste ceux qui n'en ont pas encore. Toucher un de ces produits ouvre son formulaire sur un lien vide, prêt à coller l'adresse ; une fois enregistré, il sort de la liste.
- La recherche trouve tous les mots tapés, dans n'importe quel ordre (« basmati riz » trouve « Riz basmati »), dans le nom du produit ou de sa catégorie (« surgelés » montre toute la catégorie). Sur ordinateur, `/` place le curseur dans la recherche et Échap l'efface.
- Chaque catégorie affiche son nombre de produits ; toucher son titre la replie. Les catégories repliées sont mémorisées sur chaque appareil, et toujours dépliées pendant une recherche ou un filtre.
- Le nombre de produits affichés est indiqué en tête de liste, et les produits en rupture (quantité 0) sont signalés à part de ceux à racheter.
- Quand la recherche ne trouve rien, un bouton propose d'ajouter le produit avec le nom déjà saisi ; si le produit existe hors du filtre choisi, un bouton propose de chercher dans tout le stock.

#### Caisses

- Créer les caisses où les produits sont rangés à la maison, les renommer, les supprimer et les mettre dans l'ordre où on les compte. Supprimer une caisse laisse ses produits dans le stock.
- Ouvrir une caisse pour cocher ses produits, avec une recherche, des filtres et « Tout cocher » par catégorie. Chaque coche est enregistrée aussitôt.
- Un produit peut être dans plusieurs caisses. On les choisit aussi dans sa fiche.
- « Sans caisse » liste les produits pas encore rangés, avec le choix d'une caisse pour chacun.

### 2. Suivre la quantité en stock

- Chaque produit porte une quantité actuelle.
- Boutons `+` et `−` pour ajuster rapidement la quantité (on consomme un paquet, on en range un).
- Consulter l'historique de chaque produit : qui a ajouté, retiré, acheté ou modifié quoi, et quand. Les `+` et `−` faits d'affilée par la même personne sont regroupés sur une ligne.

### 3. Compter ce qu'il reste

- Avant les courses, l'écran « Inventaire » affiche les produits de chaque caisse en grille. On touche un produit autant de fois qu'il en reste ; un appui long le remet à 0.
- Un produit rangé dans plusieurs caisses est compté dans chacune, et les quantités s'additionnent.
- Un onglet « Sans caisse » regroupe les produits pas encore rangés.
- On peut s'arrêter, reprendre, ou compter à deux sur deux téléphones.
- À la fin, le compte devient le stock et la liste de courses se calcule. Les caisses oubliées sont signalées, et on peut revenir corriger tant qu'aucun achat n'est validé.

### 4. Générer la liste de courses

- Chaque produit a une **quantité voulue** (ex. « 5 paquets de pâtes ») : ce qu'il faut avoir après les courses.
- Dès qu'il en manque, le produit entre dans la liste, qui propose d'acheter la différence : s'il en reste 3 sur 5, elle en propose 2. Un produit à 0 voulu n'y entre jamais.
- Pendant les courses, on coche les produits achetés, en corrigeant si besoin la quantité achetée. Valider les achats ajoute les quantités achetées au stock.
- Les coches sont gardées et partagées par toute la famille jusqu'à la validation : on peut cocher en passant la commande d'un drive, puis valider à la livraison, depuis n'importe quel téléphone.
- La liste est regroupée par catégorie, comme le stock, et se manipule d'une main sur le téléphone. Un filtre par catégorie, en pastilles, n'affiche que les produits d'un rayon ; les articles ponctuels restent affichés et les produits cochés hors du filtre sont validés avec les autres.
- On peut ajouter à la main un article ponctuel à la liste (hors stock suivi).
- Chaque produit peut avoir des **liens de commande en ligne** : l'adresse de sa fiche sur le site où l'on commande (La Fourche, un drive…), une par référence achetée (marque, format), avec un nom pour les distinguer (« Barilla 500 g »). Dans la liste de courses, un bouton par lien (« Barilla 500 g · lafourche.fr ↗ ») ouvre la fiche dans un nouvel onglet pour l'ajouter au panier ; on revient ensuite cocher le produit. L'application ne remplit pas le panier elle-même et ne passe jamais commande.
- **Commande guidée** : « Commander sur La Fourche » présente les produits un par un, avec la quantité à ajouter et un bouton par lien. De retour dans l'application, « Ajouté au panier, suivant » coche le produit et passe au suivant ; « Indisponible » le garde sur la liste avec une mention. Les produits sans lien viennent en dernier, avec un champ pour coller l'adresse de leur fiche, qui servira aux commandes suivantes. Un récapitulatif termine la commande ; on paie soi-même sur le site, et on valide les achats à la livraison. On peut s'interrompre et reprendre.

## Plus tard (idées, non prioritaires)

- Scan du code-barres pour ajouter un produit.
- Lecture du ticket de caisse pour mettre le stock à jour.
- Lieux de rangement (placard, cellier, congélateur).
- Dates de péremption et alertes.
- Tri de la liste de courses selon l'ordre des rayons du magasin.
- Journal général de toutes les modifications du stock, filtrable par personne.
- Mises à jour en temps réel entre les appareils.
- Fonctionnement hors connexion.
