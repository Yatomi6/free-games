# Jeux Gratuits

Application de bureau pour Linux qui liste les **jeux PC gratuits du moment** et les **bonus gratuits en jeu temporaires** (skins, emotes, DLC, packs, codes…) : image, description, fournisseur, valeur, date de fin et **lien direct**. Cochez « Déjà vue » sur une offre pour ne plus la confondre avec les nouvelles.

![Aperçu de Jeux Gratuits](docs/screenshot.png)

| Bonus en jeu | Détails d'une offre | Thème sombre |
| --- | --- | --- |
| ![Bonus gratuits en jeu](docs/screenshot-loot.png) | ![Fenêtre de détails](docs/screenshot-dialog.png) | ![Thème sombre](docs/screenshot-dark.png) |

## Fonctionnalités

- **Deux sections** :
  - **Jeux gratuits** : offres PC à durée limitée (Epic Games Store, Prime Gaming, STOVE, GOG, itch.io, IndieGala, Alienware Arena, Ubisoft…) et jeux **Steam gratuits** (free-to-play les plus joués, badge « Gratuit en permanence »).
  - **Bonus en jeu** : les bonus gratuits temporaires en jeu référencés par les sources (skins, emotes, DLC, packs, codes et récompenses Twitch Drops), sur PC, consoles et mobile, avec un **classement par popularité** affiché sur chaque carte (N°1, N°2…) et un tri par popularité par défaut.
- **Fiche complète** pour chaque offre : image, description, fournisseur, jeu concerné, valeur, popularité, date de fin, lien direct.
- **Case « Déjà vue »** sur chaque offre, enregistrée sur l'ordinateur (`~/.config/free-games/seen.json`). Elle reste cochée après un redémarrage.
- **Onglets** *À découvrir*, *Déjà vues* et *Toutes*, avec compteurs.
- **Recherche instantanée** (raccourci `Ctrl+K`) sur le titre, le jeu, le fournisseur et les plateformes.
- **Filtre par fournisseur** et **tri** : popularité, plus récents, fin imminente, meilleure valeur, ordre alphabétique.
- **Fenêtre de détails** : description complète et étapes pour récupérer le jeu ou le bonus.
- **Actualisation** manuelle (bouton ou `F5`) et automatique toutes les 15 minutes. Cache local de 10 minutes pour un démarrage rapide et un affichage de secours hors ligne.
- **Thème clair / sombre**, interface en français, police Google Sans Flex.
- Les liens s'ouvrent dans le navigateur par défaut ; l'application n'affiche aucune page web externe.

## Installation

### AppImage (recommandé)

Téléchargez `free-games-<version>-x86_64.AppImage` depuis les [releases](https://github.com/Yatomi6/free-games/releases/latest), puis :

```bash
chmod +x free-games-*-x86_64.AppImage
./free-games-*-x86_64.AppImage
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

- **GamerPower** (API publique) :
  - `type=game&platform=pc` pour les jeux PC gratuits à durée limitée ;
  - `type=loot` pour les bonus en jeu, toutes plateformes. Les offres sans date de fin publiées depuis plus d'un an sont ignorées (listings obsolètes), et les offres terminées sont masquées automatiquement, y compris pendant que l'application est ouverte.
  - Les descriptions et étapes fournies par GamerPower sont affichées telles quelles, en anglais.
- **freetokeep.gg** (API JSON publique `/api/v1/offers`, sans clé) : offres « free to keep » en cours sur Prime Gaming, STOVE, Epic Games Store, GOG, Ubisoft Store et Steam. Le fournisseur est la boutique ; « Voir l'offre » ouvre la fiche freetokeep.gg qui contient le lien de récupération. Les jeux déjà listés par GamerPower sont dédupliqués.
- **Steam** :
  - jeux gratuits en permanence : les 24 free-to-play les plus joués (`ISteamChartsService/GetMostPlayedGames` + `appdetails` en français, hors logiciels de type utilitaire comme OBS Studio), marqués « Gratuit en permanence » avec leur pic de joueurs ;
  - promotions 100 % (`maxprice=free&specials=1`) : jeux offerts (section Jeux gratuits) et DLC offerts (section Bonus en jeu), dédupliqués avec les offres GamerPower ;
  - les fiches Steam (nom, description, genres, image) sont mises en cache 7 jours (`cache/steam-apps.json`) ; l'état « offert ou non » d'une promotion est revérifié à chaque actualisation pour ne pas rater une offre 100 %.
- **Twitch Drops** (API publique dropsalerts.com `/api/twitch/drops`) : toutes les campagnes actives ou à venir, avec le jeu, les récompenses, la durée de visionnage requise et la date de fin. La popularité affichée est le nombre de chaînes en direct renvoyé par la source (liste plafonnée par l'API, c'est donc un indicateur d'activité). L'API anonyme limite les appels à environ une requête toutes les 15 minutes : les campagnes sont mises en cache (`cache/twitch.json`) et réutilisées entre deux appels.
- **Couverture** : les bonus distribués uniquement dans le jeu ou sa boutique interne (boutique quotidienne de Clash Royale, défis de Rocket League…) n'ont pas d'API publique. L'application liste ceux qui sont relayés par GamerPower, Twitch Drops ou Steam (DLC offerts).
- **Classement par popularité** : chaque source trie ses offres avec sa propre mesure (clics GamerPower, chaînes en direct Twitch, joueurs simultanés Steam), puis les sources sont entrelacées proportionnellement (rangs en percentile) pour donner un classement global N°1, N°2… sans comparer directement des unités différentes.
- Si une source secondaire échoue (limite de requêtes, panne), ses dernières offres connues sont conservées et un bandeau le signale : le cache n'est jamais écrasé par un catalogue incomplet.
- Les liens `gamerpower.com/open/…` sont résolus vers la page du jeu ou du bonus sur la boutique ; la page GamerPower sert de lien de secours. Une résolution qui échoue pour une raison passagère n'est pas mise en cache et sera retentée à l'actualisation suivante.
- Fichiers locaux : `~/.config/free-games/seen.json` (cases cochées) et `~/.config/free-games/cache/` (catalogue, liens résolus, fiches Steam, campagnes Twitch). Aucune donnée n'est envoyée ailleurs que vers GamerPower, freetokeep.gg, Steam, dropsalerts.com et les boutiques.

## Structure du projet

```text
src/
  shared/types.ts          Types et canaux IPC partagés
  main/
    main.ts                Fenêtre Electron, IPC, stockage des offres vues
    offers.ts              Helpers purs : titres, prix, dates, entités HTML, identifiants, classement de popularité
    games.ts               Récupération GamerPower, freetokeep.gg, Steam, Twitch Drops, caches et repli par source
    preload.ts             API sécurisée exposée à l'interface (contextBridge)
    store.ts               Lecture / écriture JSON atomique
  renderer/
    App.tsx                État de l'écran et orchestration
    offersView.ts          Sélecteur pur : offres actives, recherche, onglets, tri
    components/
      TopBar.tsx           Barre supérieure, recherche, thème clair/sombre
      SectionNav.tsx       Navigation Jeux gratuits / Bonus en jeu
      OffersToolbar.tsx    Onglets, tri, filtres par fournisseur
      GameCard.tsx         Carte d'offre avec case « Déjà vue », rang et popularité
      GameDialog.tsx       Fenêtre de détails
      Feedback.tsx         Squelettes, états vides, bandeau d'erreur, notification
      Icons.tsx, Logo.tsx, ProviderAvatar.tsx
    styles.css             Thèmes clair / sombre et mise en page
    utils.ts               Dates, valeurs, popularité, compte à rebours
public/theme-init.js       Application du thème avant le premier affichage
scripts/                   Build esbuild, serveur de développement, postinstall
build/                     Icône de l'application (SVG + PNG 512×512)
docs/                      Captures d'écran du README
```

## Sécurité

- L'interface tourne avec `contextIsolation` et `sandbox` (sans accès Node), et ne communique avec le système que par une API étroite (`getCatalog`, `getSeen`, `setSeen`, `openExternal`).
- `openExternal` n'accepte que les URL `http:` et `https:` ; toute navigation et toute nouvelle fenêtre sont bloquées.
- Politique CSP stricte dans la version de production : `script-src 'self'` (aucun script inline), `connect-src 'none'`.
- L'AppImage démarre Chromium avec `--no-sandbox` (valeur par défaut d'electron-builder pour les AppImage Linux, afin de fonctionner sans droits administrateur).

## Licence

[MIT](LICENSE) © Yatomi6. Les données et images appartiennent à GamerPower, freetokeep.gg, Steam, dropsalerts.com / Twitch et à leurs éditeurs respectifs.
