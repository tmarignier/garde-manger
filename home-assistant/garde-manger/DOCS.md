# Garde-manger

Les stocks d'épicerie de la maison et la liste de courses, partagés par toute la famille.

## Premier lancement

1. Démarrez l'add-on, puis cliquez sur « Ouvrir l'interface web » (ou sur « Garde-manger » dans le menu latéral).
2. Chaque membre du foyer utilise l'application avec son compte Home Assistant : il n'y a pas d'autre compte ni de mot de passe à créer. Pour ajouter une personne : Paramètres > Personnes.

L'historique des produits indique qui a fait chaque modification, avec le nom affiché dans Home Assistant.

## Ouvrir l'application

Dans le menu latéral de Home Assistant, « Garde-manger », sur ordinateur comme dans l'application Home Assistant sur téléphone. L'application est accessible hors de la maison si Home Assistant l'est.

## Sauvegardes

Les données (`/data/garde-manger.db`) font partie des sauvegardes de Home Assistant. Pendant une sauvegarde, l'add-on est arrêté quelques secondes, le temps de copier une base fermée proprement, puis il redémarre tout seul.

Pour restaurer, restaurez l'add-on « Garde-manger » depuis une sauvegarde (Paramètres > Système > Sauvegardes).

## Désinstallation

Désinstaller l'add-on efface ses données : faites une sauvegarde avant.

Le guide complet est sur [GitHub](https://github.com/tmarignier/garde-manger/blob/main/docs/installation.md).

## Mises à jour

Une nouvelle version apparaît dans Paramètres > Modules complémentaires. Les données sont conservées ; la base est mise à jour automatiquement au démarrage. Le détail des versions est dans l'onglet « Journal des modifications ».
