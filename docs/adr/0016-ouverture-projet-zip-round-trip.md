# ADR-0016 — Ouverture d'un projet VRChat/Unity en zip, round-trip exact de notre export

Statut : accepté (demande du propriétaire, 2026-12-27).

## Contexte

Le propriétaire demande de pouvoir « ouvrir » un projet VRChat sous
forme d'import de zip : dézippé et importé comme projet courant.
L'éditeur savait déjà importer une scène seule (`.unity` YAML ou JSON,
spec 01) et exporter un zip Unity (spec 02, ADR-0011), mais pas rouvrir
un projet entier — ni le sien (round-trip), ni un projet Unity/VRChat
existant (scène + scripts attachés + matériaux + prefabs + Blueprint
ID). Contraintes héritées : 1 projet par room, solo jamais synchronisé
(ADR-0013) ; aucune dépendance zip dans le client (l'export est un zip
« stored » maison) ; le projet courant ne doit jamais être écrasé sans
confirmation ni par un zip invalide.

## Décision

- **Décompression 100 % côté client, sans dépendance**
  (`client/src/projectZip.ts`) : lecture du répertoire central ZIP,
  méthodes stored (0) et deflate (8, via `DecompressionStream`
  `deflate-raw` du navigateur), CRC32 vérifié par fichier extrait.
  Seuls les fichiers reconnus sont décompressés (pas de zip bomb par
  les assets ignorés). Garde-fous : zip ≤ 100 Mio, ≤ 5 000 entrées,
  ≤ 250 Mio décompressés au total, ≤ 20 Mio par fichier texte,
  ≤ 500 scripts ; chemins absolus/traversants (zip slip) refusés ;
  zip64, multi-disques, chiffrement et méthodes inconnues refusés avec
  un message français actionnable. Toute erreur = `ProjectZipError`
  (message français + détail brut), levée **avant** toute modification
  du projet courant.
- **Deux chemins d'import**, dans cet ordre :
  1. **Round-trip exact de notre export** : le zip Builder pour VRChat
     contient désormais, en plus de `<nom>.scene.json` (scène exacte),
     `VRChatEditorProject.json` (métadonnées de l'éditeur :
     `format`, `sceneName`, `blueprintId`, `prefabs` du projet),
     `Assets/Prefabs/*.prefab` (+ `.meta`) et
     `ProjectSettings/ProjectSettings.asset` (`productName`) ; le
     Blueprint ID est aussi reporté dans le placeholder Scene
     Descriptor. Exporter puis rouvrir redonne **le même projet** :
     scène, scripts attachés, Blueprint ID, prefabs. Unity ignore les
     métadonnées.
  2. **Import générique Unity/VRChat** : scènes
     `Assets/Scenes/*.unity` (YAML Force Text ; plusieurs scènes =
     choix dans le dialogue, première par défaut signalée ; `.unity`
     binaire refusé comme l'import existant), scripts
     `Assets/**/*.cs` (Udon#) et `*.ts` (la source TypeScript prime à
     nom égal) **retrouvés attachés** via le GUID des `.meta`
     référencé par les MonoBehaviours, matériaux `.mat` appliqués par
     GUID, prefabs `.prefab` (objet racine seul, modèle de prefab de
     l'éditeur), `ProjectSettings` (nom du projet, version Unity),
     Blueprint ID cherché dans la scène, puis ProjectSettings, puis
     descriptor/PipelineManager. `parseUnityYaml` reconnaît les
     placeholders documentés de notre export, les vraies classes SDK
     (`m_EditorClassIdentifier`) et les composants Unity natifs
     (Canvas/Animator/ParticleSystem/AudioSource) ; les inconnus sont
     signalés, les assets binaires comptés et signalés non importés —
     jamais de perte silencieuse. Racine de projet avec dossier parent
     (`MonProjet/Assets/…`) tolérée ; `Library/`/`Temp/`/`Packages/`
     ignorés pour les scènes.
- **Confirmation avant écrasement** : File/Assets > Open Project…
  ouvre un dialogue (résumé lu, avertissements, effets par contexte,
  sélecteur de scène) ; rien ne change avant « Ouvrir le projet ».
  L'application passe par `replaceProjectInContext`, partagé avec
  New Project : remplacement du projet du **contexte courant**
  uniquement — en room, projet de la room diffusé aux autres
  créateurs et sauvegardé dans sa ligne serveur (ADR-0013, solo mis
  de côté intact) ; en solo, workspace propriétaire ou session
  invité. Prefabs importés remplacent ceux du contexte, Blueprint ID
  vient du zip, sélection/historique réinitialisés, Play arrêté.
- **Parité WebMCP** (ADR-0009) : outil `import_project_zip`
  (consequential, zip en base64, `fileName`/`scenePath` optionnels,
  résumé + avertissements + scènes renvoyés) — 67 outils au total.
  Le dialogue de confirmation de l'agent IA tronque les grosses
  valeurs d'arguments (base64 jamais affiché en entier).

```mermaid
flowchart TD
    A["File > Open Project… (.zip)<br/>ou WebMCP import_project_zip (base64)"] --> B["projectZip.ts<br/>répertoire central, garde-fous,<br/>extraction ciblée + CRC"]
    B -->|zip invalide / sans scène / binaire| X["Refus français + détail brut<br/>projet courant intact"]
    B --> C{"VRChatEditorProject.json<br/>+ scene.json présents ?"}
    C -->|oui| D["Round-trip exact<br/>scène, scripts attachés,<br/>Blueprint ID, prefabs"]
    C -->|non| E["Import générique<br/>.unity YAML + scripts par GUID<br/>+ matériaux + prefabs<br/>+ ProjectSettings/Blueprint"]
    D & E --> F["Dialogue : résumé, avertissements,<br/>choix de scène si plusieurs,<br/>confirmation"]
    F -->|annuler| X2["Rien ne change"]
    F -->|ouvrir| G["replaceProjectInContext<br/>solo OU room (ADR-0013)<br/>diffusion + sauvegarde du contexte"]
```

## Conséquences

- Tests : `client/test-project-zip.ts` — round-trip exact
  export → import (scène/scripts attachés/Blueprint/prefabs
  identiques), import générique déflaté multi-scènes + choix
  explicite, script retrouvé attaché par GUID, matériau/prefab/nom/
  Blueprint relus, asset binaire signalé, YAML seul sans JSON
  (placeholders + descriptor relus), refus propres (pas un zip, sans
  scène, `.unity` binaire, zip slip, CRC incohérent).
- Limites honnêtes, documentées côté utilisateur : assets binaires
  non importés (primitives uniquement), prefab = objet racine seul,
  composants MonoBehaviour inconnus ignorés et signalés, kinds
  composites déduits prudemment en import générique (le round-trip
  exact passe par le JSON), zip64 refusé.
- L'export zip grossit légèrement (métadonnées + prefabs +
  ProjectSettings.asset) ; le README du zip documente la réouverture.

## Alternatives envisagées

- **Bibliothèque zip (JSZip/fflate)** : rejetée — le format lu est
  simple (répertoire central + stored/deflate natif), la politique du
  projet est zéro dépendance pour ce chemin (comme l'export stored),
  et les garde-fous (extraction ciblée, CRC, limites) sont plus
  directs à la main.
- **Décompression côté serveur** : rejetée — le zip est un fichier
  local de l'utilisateur, le contexte solo/room et la confirmation
  vivent dans le client, et l'espace hébergé n'a pas à recevoir des
  projets entiers.
- **Round-trip par le seul YAML Unity** : impossible fidèlement
  (kinds composites, réglages VRChat, prefabs du projet et Blueprint
  ID ne survivent pas au YAML placeholder, ADR-0011) — d'où les
  métadonnées explicites, le YAML restant le chemin générique.
