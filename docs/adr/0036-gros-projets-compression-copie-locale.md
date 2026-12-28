# ADR-0036 — Gros projets : payloads compressés, plafonds relevés, copie locale de secours

Statut : accepté (2026-12-28), précisé par ADR-0037 : `saveProject` n'existe plus, le solo est 100 % local ; compression/plafonds/copie de secours valent pour les projets de room et les échecs de sauvegarde.

## Contexte

Import du zip « Portfolio XR - Vallée alpine » (106 Mio, 220 GameObjects,
22 scripts) en production auto-hébergée : le projet s'ouvrait dans
l'éditeur, puis « Ouverture de projet refusée : Le serveur a refusé
l'action saveProject (HTTP 502) », deux fois.

Cause racine, double :

1. `server/standalone.mjs` plafonnait le corps `POST /actions` à 1 Mio et
   **détruisait la socket** au dépassement (`req.destroy()`) : le
   reverse-proxy alwaysdata répondait 502. Le JSON de la scène importée
   dépasse 1 Mio.
2. `sceneJson`/`prefabsJson` étaient plafonnés à 600 000 caractères des
   deux côtés — pire, côté standalone par `slice()` **silencieux** : un
   projet entre 600 000 caractères et 1 Mio aurait été stocké tronqué,
   donc illisible à la relecture.

Et l'UX aggravait tout : la sauvegarde échouée faisait échouer
l'ouverture entière dans les messages, alors que le projet était déjà
appliqué en mémoire — sans copie de secours, un rechargement le perdait.

## Décision

- **Compression à la frontière API** (`client/src/projectPayload.ts`,
  branchée dans `client/src/api.ts`) : `sceneJson`/`prefabsJson` de plus
  de 64 K caractères sont envoyés en gzip+base64 préfixé `gz1:`, stockés
  tels quels par les deux serveurs (chaîne opaque, **aucun changement de
  schéma ni migration**) et décompressés à la réception. Le reste du
  client ne voit que du JSON en clair. Petit payload = clair (lisible en
  base) ; ancien clair sans préfixe = lu tel quel ; navigateur sans
  `CompressionStream` = clair envoyé. Le projet synthétique comparable
  (220 objets, 22 scripts, JSON > 1 Mio) compresse à ~46 K caractères.
- **Plafonds relevés, miroir des deux serveurs** : `sceneJson`/
  `prefabsJson` ≤ 16 M caractères (espace hébergé zod + standalone
  `strProject`, qui **refuse en français** au lieu de tronquer) ; corps
  HTTP standalone ≤ 32 Mio, au-delà **413 JSON français** après drainage
  borné — jamais de socket détruite, donc plus de 502 proxy pour ça.
- **Retry client** : actions idempotentes (sauvegardes, lectures)
  réessayées sur erreur réseau ou HTTP 502/503/504 (600 ms puis 1,5 s).
  Jamais `createRoom` (créerait plusieurs rooms) ni `postSignal`.
- **Jamais de projet perdu** : un échec de sauvegarde (import, autosave,
  Ctrl+S, room ou solo) ne fait plus échouer l'ouverture. Le projet reste
  appliqué, une **copie de secours IndexedDB** locale est écrite
  (`client/src/projectBackup.ts`, contexte solo/room noté), et un bandeau
  propose **Réessayer la sauvegarde / Restaurer la copie locale /
  Ignorer**, avec message français + erreur brute. Au démarrage, une
  copie retrouvée est signalée par le même bandeau. Une sauvegarde
  réussie efface copie et bandeau. La copie est strictement locale :
  jamais synchronisée, jamais restaurée dans un autre contexte (solo ≠
  room, room A ≠ room B).

## Conséquences

- Aucune migration : les colonnes texte existantes stockent `gz1:` comme
  le clair. Un ancien client qui lirait un payload `gz1:` échouerait à le
  parser (scène par défaut + avertissement) — le client et le serveur se
  déploient ensemble, c'est acceptable et documenté ici.
- Le P2P DataChannel continue d'envoyer le projet complet en clair lors
  d'un remplacement (les ops incrémentales restent le chemin chaud) :
  limite honnête inchangée pour les très gros projets en room.
- Tests : `client/test-project-payload.ts` (synthétique 220/22,
  round-trip exact, garde-fous source) et `server/test-standalone.mjs`
  (corps 2 Mio accepté, > 32 Mio = 413 JSON, round-trip base si fournie).
