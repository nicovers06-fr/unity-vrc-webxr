# ADR-0033 — Hierarchy Unity-like : drag & drop, réordonnancement, groupes

Statut : Accepté (2026-12-28, demande de Nicolas : « je dois pouvoir
glisser déposer les objets dans la hierarchie vers le haut ou vers le
bas pouvoir les deplacer ou les uns sur les autres pouvoir creer des
groupes d'objets »).

## Contexte

La Hierarchy ne permettait que sélection, renommage, œil actif/inactif
et menu contextuel (Set Parent sans ordre ni préservation du transform
monde : l'objet sautait visuellement). Pas de réordonnancement des
frères, pas de groupe, et un réordonnancement pur n'aurait produit
aucune op de sync (les objets eux-mêmes ne changent pas).

## Décision

- **Logique pure `client/src/hierarchy.ts`** : `moveInHierarchy`
  (parent + index parmi les frères), `createGroup` (Empty parent),
  `hierarchyDropTarget` (haut/bas/milieu de ligne), matrices
  monde/locales. L'ordre des frères est l'ordre dans `scene.objects`
  filtré par `parentId` — celui que la Hierarchy, l'export `.unity`
  (`m_Children`/`m_Father`) et le round-trip relisent.
- **Drag & drop pointeur** (souris partout sur la ligne, tactile via
  la poignée ⠿ pour garder le scroll de la liste, sans molette ni clic
  milieu) : haut/bas d'une ligne = insérer avant/après parmi les
  frères (indicateur accent), milieu = déposer SUR l'objet (enfant, en
  dernier), nom de scène / zone vide = racine (déparenter). Fantôme,
  auto-scroll aux bords, Échap annule, désactivé pendant une recherche
  Hierarchy et en spectateur téléphone.
- **Transform monde préservé au reparentage**, comme Unity : nouveau
  local recalculé depuis les matrices monde (Euler XYZ, convention
  Three.js/export). Limite assumée façon lossyScale : parent à échelle
  non uniforme + rotation = cisaillement non représentable en TRS,
  décomposition au plus proche.
- **Groupes** : clic droit > « Grouper dans un Empty (groupe) » (et
  WebMCP) crée un Empty parent à la place de l'objet, mondes préservés ;
  plusieurs objets = centroïde, ordre donné = ordre des frères.
- **Même chemin partout** : drag, menu contextuel (Monter/Descendre,
  Set Parent), champ Parent de l'Inspector, clavier (Alt+↑/↓
  réordonner, Alt+→ parenter sous le frère précédent, Alt+←
  déparenter) et WebMCP `set_parent` étendu (`index`, `createGroup`,
  `groupName` — compteur 71 inchangé, `siblingIndex` exposé dans les
  résumés d'objets) appellent `moveObjectInHierarchy`/`groupObjects`
  → undo/redo, sauvegarde et validations identiques.
- **Sync multi** : nouvelle op incrémentale `order` (ids dans l'ordre)
  dans `projectSync.ts`, diffusée dès que l'ordre change — un
  réordonnancement pur converge chez les autres créateurs en ~50 ms,
  le snapshot serveur reste le filet.
- **Refus explicites** : parent = soi-même ou descendant (boucle),
  parenté/groupe du VRCWorld et des prefabs SDK rootOnly (racine
  exigée), messages français en Console / erreur WebMCP.

## Conséquences

- Réordonner, parenter, déparenter et grouper se font à la souris, au
  tactile et au clavier, sans jamais faire sauter l'objet dans la vue.
- Export `.unity` fidèle : hiérarchie et ordre des frères tels
  qu'affichés ; réouverture zip/JSON idem.
- Tests : `client/test-hierarchy.ts` (réordre, dépôt avant/après/sur,
  monde préservé parents tournés/échelonnés imbriqués, groupes, refus,
  export) + op `order` dans `client/test-project-sync.ts`.
