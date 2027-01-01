# Jam

Une « Jam » Spotify maison : l'hôte crée une session avec son compte Spotify Premium, ses amis
ajoutent des morceaux depuis leur téléphone, sans compte.

| Quoi | Où | Hébergé par |
| --- | --- | --- |
| Le site (Vue + Vuetify) | `jam-app/src/`, compilé dans `jam/` | GitHub Pages, sur https://julienhaigron.github.io/jam/ |
| Le serveur (sessions, file d'attente, dialogue avec Spotify) | `jam-app/worker/` | Cloudflare Workers, offre gratuite, sur https://jam-api.jam-app.workers.dev |

GitHub Pages ne sert que des fichiers, il ne peut pas faire tourner de serveur : d'où Cloudflare.

## Travailler dessus

Il faut Node 22.12 ou plus. Toutes les commandes se lancent dans le dossier `jam-app`.

    npm install      # la première fois
    npm run dev      # site sur http://127.0.0.1:5173/jam/ et serveur en local
    npm test         # tests des règles de la file et du dialogue avec Spotify

Pour travailler sans Spotify, vide `SPOTIFY_CLIENT_ID` dans `wrangler.jsonc` : tout tourne alors en **mode
démo**, avec une lecture simulée et des morceaux raccourcis. Remets-le avant `npm run deploy`.

Attention : une session locale et une session en ligne sur le même compte Spotify se marchent dessus.
Termine l'une avant de lancer l'autre.

`wrangler` (l'outil de Cloudflare) est bloqué en 4.172 : les versions suivantes demandent Node 22.19.

## Mettre en ligne

### 1. Le serveur

    npx wrangler login     # ouvre le navigateur pour se connecter à Cloudflare
    npm run deploy

La commande affiche l'adresse du serveur, à reporter dans `PRODUCTION_API` (`src/settings.js`) si elle change.

### 2. Le site

    npm run build

Le résultat va dans `jam/`, à la racine du dépôt. Ce dossier est à commiter avec le reste :
une fois poussé sur `main`, le site est à jour après une minute ou deux.

À refaire après chaque changement dans `src/`. Un changement dans `worker/` ne demande que `npm run deploy`.
Si les deux ont changé, commence par le serveur : l'ancien site marche avec le nouveau serveur, pas l'inverse.

### 3. Spotify

L'app s'appelle « ClaquiSound » sur https://developer.spotify.com/dashboard. Pour la recréer un jour :

1. Crée une app avec « Web API » (il faut un compte Premium).
2. Ajoute ces deux « Redirect URIs », à l'identique :
   - `https://julienhaigron.github.io/jam/`
   - `http://127.0.0.1:5173/jam/`
3. Copie le « Client ID » dans `SPOTIFY_CLIENT_ID`, dans `wrangler.jsonc`, puis `npm run deploy`.

Le « Client Secret » ne sert pas : ne le mets nulle part dans ce dépôt, il est public.

Pour qu'un ami puisse être hôte avec son propre compte Premium, ajoute-le dans « User Management »
(5 personnes au maximum). Les invités, eux, ne se connectent jamais à Spotify.

## Comment ça marche

- La file d'attente appartient au site. Il n'envoie à Spotify que le morceau suivant, 15 secondes avant
  la fin du morceau en cours : jusque-là, on peut voter, retirer ou réordonner. Spotify ne permet pas
  de modifier sa propre file.
- Chacun peut voter pour autant de morceaux qu'il veut. Le plus voté part à Spotify à la clôture du vote,
  15 secondes avant la fin du morceau en cours ; les votes des autres sont gardés pour la suite.
- L'historique note ce qu'on entend vraiment, playlist de l'hôte comprise (300 morceaux au plus).
  Après 6 h sans morceau demandé, la fête est finie : la musique de l'hôte n'est plus notée. L'historique
  disparaît avec la session, sauf ce que l'hôte en garde dans un récap.
- Les stats sont calculées par le navigateur à partir de l'historique (`src/stats.js`), et disparaissent
  avec lui. Spotify ne donne plus les genres aux petites apps : la page les demande à Wikidata, seulement
  quand on ouvre les stats, et `src/genres.js` range les centaines de sous-genres par grandes familles.
- L'hôte peut partager un récap de la soirée (`src/views/RecapView.vue`, calculs dans `src/recap.js`) :
  disque des morceaux, moments à retenir, classements, playlist à copier ou à télécharger pour Excel.
  Il est enregistré dans un « Durable Object » à part (`worker/recaps.js`), donc son lien marche encore
  quand la session est finie. Il se complète tout seul à la fin, et s'efface au bout d'un an ou quand
  l'hôte le supprime. Le lien est impossible à deviner, mais toute personne qui l'a peut lire les pseudos.
- L'hôte peut retirer un morceau de l'historique : il disparaît aussi des stats et du récap.
- Chaque session est un « Durable Object » : un mini-serveur avec ses données sauvegardées, qui se
  réveille tout seul pour surveiller le lecteur. Elle disparaît quand l'hôte la termine, quand il en
  crée une autre, ou 12 h après sa dernière visite
  (sa page laissée ouverte pendant que la jam tourne compte comme une visite).
- Les règles sont dans `worker/jam.js`, qui ne dépend ni de Cloudflare ni de Spotify.
- Chaque navigateur garde une clé aléatoire (`src/identity.js`) qui sert d'identité.
