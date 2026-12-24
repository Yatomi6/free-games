# Jeux Gratuits

Application de bureau pour Linux qui liste les **jeux PC gratuits du moment** : image, description, fournisseur, valeur, date de fin et **lien direct vers le jeu gratuit**. Cochez « Déjà vue » sur une offre pour ne plus la confondre avec les nouvelles.

![Aperçu de Jeux Gratuits](docs/screenshot.png)

| Détails d'une offre | Thème sombre |
| --- | --- |
| ![Fenêtre de détails](docs/screenshot-dialog.png) | ![Thème sombre](docs/screenshot-dark.png) |

## Fonctionnalités

- **Offres en temps réel** : jeux PC gratuits en cours (Epic Games Store, itch.io, IndieGala, STOVE, clés Steam via Alienware Arena…), triées par date de publication.
- **Fiche complète** pour chaque jeu : image, description, fournisseur, valeur, date de fin, lien direct vers la boutique.
- **Case « Déjà vue »** sur chaque offre, enregistrée sur l'ordinateur (`~/.config/free-games/seen.json`). Elle reste cochée après un redémarrage.
- **Onglets** *À découvrir*, *Déjà vues* et *Toutes*, avec compteurs.
- **Recherche instantanée** (raccourci `Ctrl+K`) sur le titre, le fournisseur et la description.
- **Filtre par fournisseur** et **tri** : plus récentes, fin imminente, meilleure valeur, plus populaires, ordre alphabétique.
- **Fenêtre de détails** : description complète et étapes pour récupérer le jeu.
- **Actualisation** manuelle (bouton ou `F5`) et automatique toutes les 15 minutes. Cache local de 10 minutes pour un démarrage rapide et un affichage de secours hors ligne.
- **Thème clair / sombre**, interface en français, police Google Sans Flex.
- Les liens s'ouvrent dans le navigateur par défaut ; l'application n'affiche aucune page web externe.

## Installation

### AppImage (recommandé)

Téléchargez `free-games-1.0.0-x86_64.AppImage` depuis les [releases](../../releases/latest), puis :

```bash
chmod +x free-games-1.0.0-x86_64.AppImage
./free-games-1.0.0-x86_64.AppImage
```

### Depuis les sources

Prérequis : Node.js 22 ou plus récent, npm, Linux x64.

```bash
npm install
npm run dev      # lance l'application en mode développement
npm run build    # vérifie les types, construit l'interface et le processus principal
npm run dist     # construit l'AppImage dans release/
npm run dist:dir # construit l'application non empaquetée dans release/linux-unpacked/
```

Si `node_modules/electron/dist` est absent après `npm install` (les versions récentes de npm n'exécutent pas toujours les scripts d'installation des dépendances), lancez `npm run postinstall` pour télécharger le binaire Electron.

## Données

- Les offres proviennent de l'API publique [GamerPower](https://www.gamerpower.com) (`type=game`, `platform=pc`). Les descriptions et les étapes de récupération sont celles de la source, en anglais.
- Le fournisseur est déduit du lien résolu et des plateformes indiquées (Epic Games Store, itch.io, IndieGala, Alienware Arena, STOVE…).
- Les liens `gamerpower.com/open/…` sont résolus vers la page du jeu gratuit sur la boutique ; la page GamerPower sert de lien de secours.
- Les offres terminées sont masquées automatiquement, y compris si la date de fin passe pendant que l'application est ouverte.
- Fichiers locaux : `~/.config/free-games/seen.json` (cases cochées) et `~/.config/free-games/cache/` (offres et liens résolus). Aucune donnée n'est envoyée ailleurs que vers GamerPower et les boutiques.

## Structure du projet

```text
src/
  shared/types.ts          Types et canaux IPC partagés
  main/
    main.ts                Fenêtre Electron, IPC, stockage des offres vues
    games.ts               Récupération GamerPower, fournisseurs, liens directs, cache
    preload.ts             API sécurisée exposée à l'interface (contextBridge)
    store.ts               Lecture / écriture JSON atomique
  renderer/
    App.tsx                État, filtres, onglets, recherche, tri
    components/            Cartes, dialogue de détails, en-têtes, icônes…
    styles.css             Thèmes clair / sombre et mise en page
    utils.ts               Dates, valeurs, compte à rebours
scripts/                   Build esbuild, serveur de développement, postinstall
build/                     Icône de l'application (SVG + PNG 512×512)
docs/                      Captures d'écran du README
```

## Sécurité

- `contextIsolation` et `sandbox` activés, `nodeIntegration` désactivé.
- L'interface ne communique avec le système que par une API étroite (`getGames`, `getSeen`, `setSeen`, `openExternal`).
- `openExternal` n'accepte que les URL `http:` et `https:` ; toute navigation est bloquée.
- Politique CSP stricte dans la version de production.
