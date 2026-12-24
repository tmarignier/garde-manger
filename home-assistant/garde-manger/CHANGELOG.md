# Journal des versions

## 3.1.0

- L'écran Stock n'a plus de boutons `+` et `−` : la quantité affichée est celle du dernier inventaire, plus les achats validés depuis. Pour corriger une erreur, touchez le produit et changez sa quantité dans sa fiche.
- Les pastilles « Fréquents » et « En rupture » disparaissent. « À racheter » et « Sans lien » restent, et un produit à 0 garde sa mention « en rupture ».
- L'historique garde les `+` et `−` déjà enregistrés.

## 3.0.1

- L'historique d'un produit n'affiche plus la note « Les modifications faites avant la version 1.3.0 de l'application ne sont pas connues. »

## 3.0.0

**Faites une sauvegarde de Home Assistant avant cette mise à jour** : la base de données change, et la restaurer est le seul moyen de revenir à une version précédente.

- Plus de compte ni de mot de passe propres à Garde-manger : Home Assistant indique qui utilise l'application. Le stock, les caisses et l'historique sont conservés, avec les noms des anciens comptes.
- L'application s'ouvre uniquement depuis Home Assistant. L'adresse directe (port 3000) et l'icône ajoutée à l'écran d'accueil ne fonctionnent plus : sur téléphone, utilisez l'application Home Assistant.
- Chaque membre de la famille a besoin d'un compte Home Assistant. « Garde-manger » apparaît dans le menu de tous, pas seulement des administrateurs.

## 2.1.4

- Moins d'espace vide sous les onglets Stock, Caisses, Inventaire et Courses.

## 2.1.3

- Dans Home Assistant sur iPhone, la bande sombre en bas de l'écran disparaît : l'application s'étend jusqu'en bas et garde seulement la place de la barre d'accueil de l'iPhone.

## 2.1.2

- Dans Home Assistant sur iPhone, la marge vide au-dessus des onglets disparaît aussi.

## 2.1.1

- Dans Home Assistant, le grand titre « Garde-manger » disparaît : la barre de Home Assistant affiche déjà le nom, et les onglets remontent en haut de l'écran.

## 2.1.0

- Commande guidée : depuis « Courses », « Commander sur La Fourche » présente les produits un par un, avec la quantité et le lien vers la fiche. « Ajouté au panier, suivant » coche le produit et passe au suivant. Vous validez le panier et payez vous-même.
- Un produit indisponible reste sur la liste, avec une mention. Un produit sans lien passe en dernier, avec un champ pour coller l'adresse de sa fiche.
- La liste de courses rappelle ce qu'il reste de chaque produit (« reste 2 sur 5 »).

## 2.0.0

**Faites une sauvegarde de Home Assistant avant cette mise à jour** : la base de données change, et la restaurer est le seul moyen de revenir à une version précédente.

- Nouvel écran « Inventaire » : avant les courses, comptez ce qu'il reste, caisse par caisse. Un toucher ajoute 1, un appui long remet à 0. À la fin, le compte devient le stock et la liste de courses se calcule.
- On peut compter à deux téléphones, s'arrêter et reprendre, puis corriger tant qu'aucun achat n'est validé.
- Une seule « quantité voulue » par produit remplace le seuil minimum et la quantité cible. Elle reprend votre cible, ou votre seuil s'il n'y avait pas de cible.
- Un produit entre dans la liste de courses dès qu'il en manque : la première liste peut être plus longue que d'habitude.
- L'historique d'un produit montre les inventaires (« Compté 4 → 2 »).

## 1.10.0

- Nouvel écran « Caisses » : créez les caisses où vos produits sont rangés, mettez-les dans l'ordre où vous les comptez et cochez les produits de chacune. Un produit peut être dans plusieurs caisses.
- La fiche d'un produit permet aussi de choisir ses caisses, et « Sans caisse » liste les produits pas encore rangés.
- Le stock et la liste de courses ne changent pas. Les caisses préparent l'inventaire caisse par caisse d'une prochaine version.

## 1.9.1

- Sur ordinateur, les pastilles de filtre du stock passent à la ligne au lieu de dépasser à droite : elles sont toutes accessibles à la souris. Sur téléphone, la rangée se fait toujours glisser du doigt.

## 1.9.0

- Nouvelle pastille « Sans lien » dans le stock : les produits qui n'ont pas encore de lien de commande en ligne. Toucher un produit ouvre son formulaire sur un lien vide, prêt à coller l'adresse.
- Nouvelle pastille « Fréquents » dans le stock : les produits que la famille ajuste le plus souvent avec `+` et `−`, sans passer par la recherche. Elle apparaît dès qu'un produit a été ajusté au moins deux fois dans les 30 derniers jours.

## 1.7.0

- Chaque produit peut avoir des liens de commande en ligne, par exemple ses fiches sur La Fourche : un par référence achetée (marque, format), avec un nom. Dans la liste de courses, un bouton par lien ouvre la fiche pour l'ajouter au panier.

## 1.6.0

- Les cases cochées de l'écran Courses et les quantités achetées sont gardées jusqu'à « Valider les achats », et partagées par toute la famille : on peut cocher en passant la commande d'un drive, puis valider à la livraison, depuis n'importe quel téléphone.
- Un produit coché reste dans la liste jusqu'à la validation, même si quelqu'un en retrouve à la maison entre-temps.
- Les coches faites avec la version précédente sur un téléphone sont reprises à la première ouverture de l'écran Courses.

## 1.5.1

- « Mon compte », « Comptes » et « Se déconnecter » passent en bas de l'écran, au-dessus de la version. En haut, il ne reste que Stock et Courses.

## 1.5.0

- Recherche sur plusieurs mots, dans n'importe quel ordre, et aussi dans le nom de la catégorie.
- Catégories repliables, avec leur nombre de produits ; chaque appareil mémorise les siennes.
- Nombre de produits affichés en tête du stock.
- Badge « en rupture » pour les produits à 0, distinct de « à racheter ».
- Sur ordinateur, `/` place le curseur dans la recherche et Échap l'efface.

## 1.4.0

- Stock plus compact : une ligne par produit. « Modifié par … » et le lien « Historique » s'affichent en touchant le nom du produit.
- Filtres en pastilles, avec « À racheter » et « En rupture » et leur nombre de produits.
- La recherche et les filtres restent en haut de l'écran pendant qu'on fait défiler le stock, et sont conservés en passant par la liste de courses.
- Quand la recherche ne trouve rien, un bouton propose d'ajouter le produit avec le nom déjà saisi.

## 1.3.1

- Le numéro de version de l'application s'affiche en bas de chaque écran.

## 1.3.0

- Historique de chaque produit : le lien « Historique » sous un produit montre qui l'a ajouté, retiré, acheté ou modifié, et quand. L'historique commence avec cette version.

## 1.2.0

- Renommer une catégorie, depuis la section « Catégories » en bas du stock.

## 1.1.0

- Filtre par catégorie dans le stock et dans la liste de courses.

## 1.0.0

Première version :

- comptes de la famille, avec un administrateur qui crée les autres comptes ;
- stock des produits par catégorie, avec les boutons `+` et `−` ;
- liste de courses calculée à partir des seuils, articles ponctuels et validation des achats ;
- add-on Home Assistant : ingress, accès direct sur le port 3000, sauvegardes.
