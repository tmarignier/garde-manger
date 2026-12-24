# Installation

Garde-manger s'installe comme **add-on Home Assistant** : il tourne sur le serveur Home Assistant du foyer, démarre avec lui, et ses données font partie des sauvegardes de Home Assistant. Ce guide décrit l'installation, l'accès de la famille et les mises à jour. L'application ne fonctionne pas sans Home Assistant, qui identifie les personnes.

## 1. Ce qu'il faut

- **Home Assistant OS** (ou Home Assistant Supervised) : ce sont les seules installations de Home Assistant qui gèrent les add-ons. Le type d'installation est indiqué dans Paramètres > À propos.
- Un serveur **`amd64`** (PC, mini-PC, NUC) ou **`aarch64`** (Raspberry Pi 4 ou 5, Home Assistant Green ou Yellow) : Paramètres > Système > Matériel. Les autres architectures (Raspberry Pi 3 en 32 bits par exemple) ne sont pas prises en charge.
- Un **compte administrateur** de Home Assistant, pour installer l'add-on.

## 2. Installer l'add-on

Le plus simple : depuis un navigateur connecté à Home Assistant, ce bouton ouvre directement l'ajout du dépôt.

[![Ajouter le dépôt à Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Ftmarignier%2Fgarde-manger)

Ou à la main :

1. Dans Home Assistant : Paramètres > Modules complémentaires > Boutique des modules complémentaires.
2. Menu ⋮ en haut à droite > Dépôts, ajouter `https://github.com/tmarignier/garde-manger`, puis fermer.
3. Recharger la page : l'add-on **Garde-manger** apparaît dans la boutique.

Ensuite :

1. Cliquer sur l'add-on **Garde-manger**, puis **Installer**. Home Assistant télécharge une image toute prête : l'installation prend moins d'une minute.
2. Dans l'onglet Info, activer :
   - **Démarrer au démarrage**, pour qu'il tourne en permanence ;
   - **Chien de garde**, pour qu'il redémarre s'il s'arrête ;
   - **Afficher dans la barre latérale**.
3. Cliquer sur **Démarrer**. L'onglet Journal doit afficher `garde-manger listening on http://localhost:3000`.

## 3. Donner accès à la famille

Garde-manger n'a ni compte ni mot de passe à lui : chacun l'utilise avec son **compte Home Assistant**. Pour ajouter un membre du foyer : Paramètres > Personnes, créer la personne et l'autoriser à se connecter. Un compte non administrateur suffit.

Tout le monde voit et modifie le même stock. L'historique des produits indique qui a fait chaque modification, avec le nom affiché dans Home Assistant.

## 4. Ouvrir l'application

- **Sur ordinateur** : « Garde-manger » dans le menu latéral de Home Assistant.
- **Sur téléphone** : au même endroit, dans l'application Home Assistant (iPhone ou Android).

L'application ne s'ouvre que depuis Home Assistant : elle n'a pas d'adresse directe.

## 5. Depuis l'extérieur

Le choix d'un accès depuis l'extérieur revient à chacun. Si Home Assistant est accessible de l'extérieur, l'application l'est aussi, par son menu latéral.

## 6. Sauvegardes

L'add-on est inclus dans les sauvegardes de Home Assistant (Paramètres > Système > Sauvegardes). Pendant la sauvegarde, il est arrêté quelques secondes pour copier une base fermée proprement, puis redémarre tout seul.

Conseils :

- programmer une **sauvegarde automatique** quotidienne, la nuit ;
- envoyer les sauvegardes **hors du serveur** (NAS, stockage en ligne, Home Assistant Cloud), pour survivre à une panne du disque.

Pour restaurer : Paramètres > Système > Sauvegardes, choisir la sauvegarde, puis restaurer l'add-on « Garde-manger ».

## 7. Mises à jour

Quand une nouvelle version est publiée, Home Assistant la propose dans Paramètres > Modules complémentaires (et dans Paramètres, en haut). **Mettre à jour** télécharge la nouvelle version et redémarre l'add-on ; les données sont conservées et la base est mise à jour automatiquement au démarrage. Cocher « Créer une sauvegarde » avant la mise à jour permet de revenir en arrière. Les nouveautés de chaque version sont dans l'onglet « Journal des modifications » de l'add-on.

## En cas de problème

- **L'add-on n'apparaît pas dans la boutique** : vérifier l'adresse du dépôt, puis menu ⋮ > **Rechercher des mises à jour** et recharger la page. S'il n'apparaît toujours pas, l'architecture du serveur n'est sans doute pas prise en charge (voir [Ce qu'il faut](#1-ce-quil-faut)).
- **« Garde-manger » n'est pas dans le menu latéral** : activer « Afficher dans la barre latérale » sur la page de l'add-on, puis recharger la page.
- **« Home Assistant ne vous reconnaît plus »** : la session a expiré. Rouvrir l'application depuis le menu latéral, ou se reconnecter à Home Assistant. Si le message reste, mettre Home Assistant à jour.
- **L'icône de l'écran d'accueil ou l'adresse en `:3000` ne répond plus** : elles ne fonctionnent plus depuis la version 3.0.0. Ouvrir l'application depuis Home Assistant.
- **Autre souci** : l'onglet Journal de l'add-on affiche les erreurs. Les problèmes se signalent sur [GitHub](https://github.com/tmarignier/garde-manger/issues), avec le journal et la version de l'add-on.

Désinstaller l'add-on **efface ses données** : faire une sauvegarde avant.

La publication des versions et l'installation d'une version de développement sont décrites dans [Publier une version](publication.md).
