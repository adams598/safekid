# SafeKid

Une puce GPS portée par l'enfant, une application pour les parents : position sur la carte, alerte quand l'enfant quitte un lieu sûr ou appuie sur SOS, chemin pour le rejoindre, partage avec les proches, rapports.

- `backend/` : serveur (Node.js, Express, Socket.io, PostgreSQL)
- `app/` : application iPhone, Android, tablette et ordinateur (Expo, React Native)

## Essayer sur son ordinateur

Il faut Node.js 22 ou plus récent. Aucune base de données ni clé à installer.

Terminal 1, le serveur :

```
cd backend
npm install
npm run dev
```

Terminal 2, l'application :

```
cd app
npm install
npm run web
```

Dans l'application, créez un compte, ajoutez un enfant, puis utilisez le code de puce `DEMO1` (ou `DEMO2`).

Terminal 3, faire bouger la puce de démonstration :

```
cd backend
npm run simulate -- --scenario sortie
```

Scénarios : `maison`, `sortie`, `retour`, `sos`, `batterie`. Options : `--puce 2`, `--lat`, `--lng`, `--vitesse 5`.

Sur un téléphone, en Wi-Fi sur le même réseau : `npm start` dans `app/`, puis scannez le QR code avec Expo Go. Les notifications téléphone fermé demandent une version installée de l'application (compte Expo).

## Paquet sans installation (Windows)

`npm run pack:demo` dans `backend/` construit `dist-demo/SafeKid` : un dossier à envoyer en ZIP, qui se lance d'un double-clic. Il faut seulement Node.js sur l'ordinateur.

## Réglages

Copiez `backend/.env.example` en `backend/.env` et `app/.env.example` en `app/.env`. Ces fichiers ne doivent jamais être envoyés sur GitHub.

| Ce qui manque | Sans cela |
| --- | --- |
| Clé Google « Routes API » (serveur) | pas de chemin dessiné ; le bouton Google Maps fonctionne |
| Clé Google Maps (application) | OpenStreetMap sur le web, Plans sur iPhone ; obligatoire pour la version Android installée |
| Serveur d'emails | « Mot de passe oublié » indisponible |
| Projet Expo | alertes seulement quand l'application est ouverte |

En production, `DATABASE_URL` (PostgreSQL) et `WEB_ORIGINS` sont nécessaires. Construire : `npm run build && npm start` dans `backend/`, `npm run build:web` dans `app/`. Avec `WEB_DIR=../app/dist`, le serveur affiche aussi le site.

## Vraies puces

`npm run device:create` dans `backend/` enregistre une puce et donne son code à imprimer sur la boîte. Les traceurs du commerce passent par une passerelle [Traccar](https://www.traccar.org) qui transmet les positions à `POST /internal/traccar` avec l'en-tête `x-gateway-secret`.

## Vérifier

```
cd backend && npm run type-check && npm test
cd app && npm run type-check && npm test
```
