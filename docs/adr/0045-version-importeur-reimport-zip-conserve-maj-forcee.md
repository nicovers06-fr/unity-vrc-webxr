# ADR-0045 — Version d'importeur estampillée, réimport proposé, zip source conservé, mise à jour forcée détectée

Statut : accepté (2026-12-28). Précise l'ADR-0037 (solo local),
l'ADR-0026 (PWA/service worker) et les ADR d'import 0038–0044.

## Contexte

Après le déploiement de l'ADR-0044, Nicolas : « Je comprends pas ça
as rien changé » — capture téléphone spectateur, titre toujours
« Vall xE9e », bancs éclatés, pancarte tronquée. Trois hypothèses,
toutes plausibles et non distinguables depuis l'extérieur :

1. **Projet déjà importé rouvert tel quel** : le solo vit en
   IndexedDB (ADR-0037), ses transforms/textures sont figés au moment
   de l'import. Un correctif d'importeur ne s'applique qu'en
   réimportant le zip ; rien dans l'UI ne le disait, et rien ne
   distinguait un projet importé par l'ancien importeur.
2. **Ancien bundle servi** : service worker / cache navigateur. En
   production, le précache du SW listait des dizaines d'anciens
   bundles hashés accumulés dans `dist/assets` (déploiements
   successifs sans nettoyage) : installation du nouveau SW gonflée,
   et un seul 404 dans `cache.addAll` la faisait échouer entière.
   Aucune version n'était visible dans l'UI pour vérifier.
3. **Correctif inefficace sur le vrai zip** : invérifiable sans
   savoir quelle version a produit le projet affiché.

Vérification production au moment du diagnostic : index servi en
`no-cache` référençant le bundle courant (correctifs ADR-0044
présents), `/sw.js` généré avec le précache accumulé ci-dessus,
`/health` OK. Le titre « xE9e » de la capture prouve au minimum que
la scène affichée venait d'un import antérieur à l'ADR-0044.

## Décision

- **Versions visibles** (`client/src/importMeta.ts`, source unique) :
  `APP_VERSION` + `IMPORTER_VERSION` (45 = ADR-0044 + présent ADR),
  affichées barre de statut, Help > À propos (menu + dialogues
  téléphone/bureau), Console au démarrage, résumé d'import, WebMCP
  (`get_editor_state.appVersion/importerVersion/import`,
  `application_pwa` status). Règle : tout correctif changeant le
  résultat d'un import incrémente `IMPORTER_VERSION` dans le même
  changement.
- **Tampon d'import** : chaque scène produite par l'import zip porte
  `SceneData.importMeta` (version d'importeur, fichier, scène,
  horodatage), voyageant solo/room/export round-trip, relu
  défensivement par `parseSceneJson`. Projet sans tampon mais avec
  traces d'import (mesh importé, matériau/slot non résolu) = importé
  avant l'estampillage, donc ancien.
- **Bandeau de réimport** à l'ouverture d'un projet importé par une
  version plus ancienne : « L'import a été amélioré, réimporte ton
  zip pour en profiter » + explication (rouvrir ne réapplique pas les
  correctifs, le réimport remplace le projet courant) + bouton
  réimport + Ignorer (mémorisé par projet + version courante).
  Téléphone spectateur : bandeau visible, réimport sur tablette/PC
  (invariant ADR-0020 inchangé). Log Console équivalent, une fois par
  projet/version.
- **Zip source conservé** (`client/src/sourceZipStore.ts`) : dernier
  zip importé en IndexedDB de ce navigateur (métadonnées et Blob sous
  clés séparées, stockage persistant demandé), jamais envoyé au
  serveur. Bandeau = réimport en un clic si le zip conservé
  correspond au projet (nom ou fichier d'origine), sinon sélecteur de
  fichier. Échec de conservation (quota) non bloquant, dit en
  Console. Parité WebMCP : `import_project_zip` avec
  `reimportStored=true` (compteur 71 inchangé).
- **Mise à jour forcée détectée** : vérification SW au démarrage, au
  retour au premier plan, au focus, au retour en ligne, puis toutes
  les 5 minutes ; bandeau « Nouvelle version, recharger » qui purge
  **tous** les caches de l'origine avant activation/rechargement ;
  navigation revalidée `no-cache` dans le SW ; précache limité aux
  assets référencés par `index.html` (plus tout `dist/assets`) ;
  `/health` expose `frontBundle` (bundle JS référencé + version SW)
  pour vérifier la production sans deviner.

## Limites honnêtes

- Le zip conservé est le **dernier** importé, dans **ce** navigateur :
  autre appareil/navigateur ou quota refusé = réimport à la main.
- Un projet importé avant ADR-0045 sans mesh importé ni matériau non
  résolu (scène Unity purement primitive) n'est pas détecté comme
  ancien import : pas de bandeau, le réimport manuel reste possible.
- La purge des caches au rechargement ne touche ni IndexedDB (solo,
  assets, zip conservé) ni le localStorage : aucun projet perdu.
- Si le correctif reste inefficace sur le vrai zip (hypothèse 3), le
  tampon + le diagnostic positions monde (ADR-0043) donnent les
  chiffres pour le prouver au lieu de deviner.

## Vérification

`client/test-import-meta.ts` (états d'import, message, fermeture,
tampon round-trip, correspondance zip conservé, garde-fous source),
`client/test-pwa.ts` § ADR-0045 (purge, vérification fréquente,
précache référencé, navigation no-cache, `/health`). Typecheck et
suites client/serveur verts ; production vérifiée par curl (index,
bundle, sw.js, health) avant et après déploiement.
