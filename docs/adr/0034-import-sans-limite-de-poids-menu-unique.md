# ADR-0034 — Import de projet Unity sans limite de poids, menu Open Project unique

Statut : accepté (demande du propriétaire, 2026-12-28 : « Enlève la
limite de poids pour les imports de projets unity ! » et « l'option de
menu est en double : enlève celle qui est dans "Assets" »).

Remplace, dans ADR-0016, les garde-fous de taille (zip ≤ 100 Mio,
≤ 5 000 entrées, ≤ 250 Mio décompressés, ≤ 20 Mio par fichier texte,
≤ 500 scripts, zip64 refusé) et l'entrée de menu File/Assets. Le reste
d'ADR-0016 (round-trip exact, import générique, confirmation avant
écrasement, parité WebMCP) est inchangé.

## Contexte

Un vrai projet Unity/VRChat dépasse facilement 100 Mio (textures,
meshes, audio). L'ancien import chargeait le zip entier en mémoire
(`file.arrayBuffer()`, octets gardés pendant le dialogue de
confirmation) puis refusait au-delà de plafonds arbitraires : les
projets réels du propriétaire ne s'ouvraient pas. L'option
« Open Project… » existait en double, dans File et dans Assets.

## Décision

- **Aucune limite de poids imposée** : ni taille du zip, ni nombre
  d'entrées, ni taille décompressée totale ou par fichier, ni nombre
  de scripts. **Zip64 pris en charge** (enregistrement de fin zip64,
  champs extra 0x0001 : projets > 4 Gio et > 65 535 entrées).
- **Lecture en flux, mémoire propre** (`client/src/projectZip.ts`) : la
  source est le `File`/`Blob` choisi, jamais chargé en entier. Seule la
  queue du fichier (fin de répertoire) puis le répertoire central sont
  lus, par tranches (`Blob.slice`) et parsés en flux (tampon consommé
  jeté). Seuls les fichiers reconnus (scène, scripts + `.meta`,
  matériaux, shaders, prefabs, `ProjectSettings`, métadonnées) sont
  extraits, eux aussi en flux : décompression incrémentale
  (`DecompressionStream`), CRC32 et décodage texte au fil de l'eau,
  cache par chemin. Les assets binaires ignorés (textures, meshes,
  audio…) ne sont **ni lus ni décompressés** : un zip de plusieurs Gio
  de textures s'ouvre sans les charger. Le dialogue de confirmation
  garde le `File`, relu par tranches si l'utilisateur change de scène.
- **Progression visible** pour les gros zips : phases répertoire →
  extraction (fichiers reconnus, octets et nombre de fichiers) →
  analyse, rapportées par `onProgress` et affichées dans un dialogue
  (barre + pourcentage + fichier en cours) dès que l'import dure plus
  de 250 ms. Même progression pour l'import d'une scène seule
  (`.unity`/`.json`, lu en flux) et pour le décodage base64 de
  l'outil WebMCP `import_project_zip` (décodé par morceaux vers un
  `Blob`, jamais la chaîne binaire entière).
- **Saturation réelle honnête** : si le navigateur manque réellement de
  mémoire (scène YAML ou script gigantesque à reconstruire), l'erreur
  est française, dit qu'aucune limite n'est imposée mais que l'onglet
  sature, et garde le détail brut (`RangeError`, message navigateur).
  Le projet courant reste intact dans tous les cas d'échec.
- **Garde-fous conservés** (ce ne sont pas des limites de poids) :
  chemins absolus/traversants (zip slip) refusés, CRC vérifié sur
  chaque fichier extrait, zip multi-disques / chiffré / méthode de
  compression inconnue refusés avec un message français actionnable.
- **Menu unique** : « Open Project… (.zip VRChat/Unity) » ne vit plus
  que dans **File** ; l'entrée en double dans **Assets** est retirée.

```mermaid
flowchart TD
    A["File > Open Project… (.zip)<br/>ou WebMCP import_project_zip (base64 par morceaux)"] --> B["projectZip.ts<br/>Blob lu par tranches, répertoire central en flux<br/>zip64 accepté, aucun plafond"]
    B --> C["Extraction en flux des seuls fichiers reconnus<br/>décompression + CRC + décodage incrémentaux<br/>progression affichée"]
    C -.->|"assets binaires ignorés"| X["Jamais lus ni décompressés<br/>comptés et signalés"]
    C --> D["Dialogue : résumé, avertissements,<br/>choix de scène, confirmation"]
    D -->|annuler| X2["Rien ne change"]
    D -->|ouvrir| E["replaceProjectInContext<br/>solo OU room (ADR-0013)"]
    B & C -->|zip invalide / saturation navigateur| F["Refus français + détail brut<br/>projet courant intact"]
```

## Conséquences

- Tests : `client/test-project-zip.ts` §5 — zip de 112 Mio (gros asset
  binaire stocké, jamais lu) ouvert depuis un `Blob` avec progression
  répertoire → extraction → analyse ; zip64 (sentinelles + champs
  extra) ouvert ; 5 102 entrées et 501 scripts tous importés ; script
  de plus de 20 Mio décompressé importé en entier ; menu Open Project
  présent une seule fois (File, absent d'Assets). Les refus propres
  d'ADR-0016 (pas un zip, sans scène, `.unity` binaire, zip slip, CRC)
  restent couverts.
- Limite honnête restante : la scène et les scripts reconnus doivent
  tenir en mémoire pour être reconstruits/édités (c'est le modèle de
  l'éditeur) ; au-delà, c'est la saturation navigateur ci-dessus, pas
  un plafond de l'éditeur. Le base64 WebMCP reste par nature en
  mémoire côté appelant ; File > Open Project… est la voie des très
  gros projets.
- Doc utilisateur (`projet.md`, `interface.md`), spec 01, skill
  import/export et aide intégrée alignées dans le même changement.
  Compteurs inchangés (71 outils WebMCP, 42/42/9).

## Alternatives envisagées

- **Relever les plafonds** (500 Mio, etc.) : rejeté — le propriétaire
  demande la suppression, et tout plafond finit par refuser un vrai
  projet.
- **Décompression côté serveur** : rejeté comme dans ADR-0016 (fichier
  local, contexte solo/room et confirmation dans le client).
- **Bibliothèque zip en flux (fflate/JSZip)** : rejetée — le format lu
  reste simple (répertoire central + stored/deflate natif), zéro
  dépendance sur ce chemin, et la lecture par tranches du `Blob` donne
  le contrôle mémoire exact (assets ignorés jamais touchés).
