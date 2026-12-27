# ADR-0025 — VRCWorld = Scene Descriptor + spawn

Statut : accepté (demande du propriétaire, 2026-12-27 : « ces erreurs
n'ont aucun sens … sur vrc le spawn c'est un VRCWorld »).
Specs associées : [01 — Éditeur](../specs/01-editeur.md),
[02 — Export VRChat](../specs/02-export-vrchat.md),
[04 — VR WebXR](../specs/04-vr-webxr.md). Complète ADR-0011
(placeholders) et ADR-0016 (ouverture de projet zip) sans les réécrire.

## Contexte

Sur VRChat, le monde est défini par le prefab officiel **VRCWorld** du
SDK Worlds : il porte le **VRC Scene Descriptor** et définit le spawn
(son Transform, ou son enfant « Spawn Point » référencé dans le champ
Spawns du descriptor). Il n'y a pas un « Spawn Point » et un descriptor
à valider séparément.

L'éditeur modélisait pourtant les deux comme des exigences distinctes :
un objet prêt à poser « Spawn Point + VRC Scene Descriptor » (kind
interne `spawn`) et deux erreurs bloquantes séparées (« Aucun Spawn
Point », « Aucun VRC Scene Descriptor (Add Component … sur le Spawn) »).
Sur un projet importé contenant VRCWorld + Spawn Point, les deux erreurs
s'affichaient : à l'import Unity, le descriptor du VRCWorld est un
MonoBehaviour dont le GUID SDK est inconnu hors Unity (ou un placeholder
de notre export), donc `sceneDescriptor.enabled` ne survivait pas, et
l'objet VRCWorld n'avait pas le kind `spawn`.

## Décision

- **Un seul concept** : `isVrcWorldObject` / `hasSceneDescriptor` /
  `findSpawnObject` / `normalizeVrcWorldObjects` dans
  `client/src/model.ts`. Un objet VRCWorld — instancié depuis le
  catalogue SDK (`sdkPrefabId: "vrcWorld"`), importé d'un zip Unity
  (placeholder descriptor, prefab déplié, GUID inconnu) ou relu d'un
  ancien JSON — vaut **descriptor + spawn**, même si
  `sceneDescriptor.enabled` est faux. Un descriptor manuel actif vaut
  aussi spawn. Un Spawn Point seul ne définit pas le monde.
- **Validation** : une seule erreur bloquante actionnable quand le
  VRCWorld manque (« Aucun VRCWorld : … Ajoute le prefab VRCWorld depuis
  Project > Packages > VRChat SDK - Worlds > Prefabs »), jamais les deux
  erreurs séparées ni « Add Component sur le Spawn ». Doublons
  VRCWorld/descriptor : un avertissement.
- **Création** : le prêt à poser du menu Essentiels VRChat crée un
  **VRCWorld** (nom, racine forcée, `sdkPrefabId: "vrcWorld"`,
  descriptor + Udon réglages du monde) ; le kind interne historique
  `spawn` est conservé pour la compatibilité des scènes/rooms/prefabs.
  La scène de départ « Map VRChat » commence par le VRCWorld, sans
  Spawn Point séparé.
- **Import** : `parseUnityYaml` et `parseSceneJson` normalisent le
  VRCWorld reconnu (kind `spawn`, descriptor actif, prefab SDK) et
  repèrent son enfant « Spawn Point » comme Transform de spawn
  (`findSpawnObject` : Play, entrée VR, champ Spawns exporté).
- **Export** : le placeholder descriptor est exporté pour tout VRCWorld
  (même descriptor inhérent non coché), Spawns référence l'enfant Spawn
  Point s'il existe, et le README du zip dit de **glisser le vrai
  VRCWorld.prefab** à la place du placeholder — aucun descriptor à
  ajouter à la main (ADR-0011 inchangé : aucune copie du prefab SDK).

## Conséquences

- Projet importé avec VRCWorld → 0 erreur spawn/descriptor ; scène vide
  → une erreur VRCWorld actionnable. Tests : `client/test-catalog.ts`
  §7 et `client/test-project-zip.ts` §3b.
- L'Inspector ne propose pas « Remove Component » pour le descriptor
  d'un VRCWorld (inhérent au prefab) ; le composant reste ajoutable à la
  main sur un autre objet (cas SDK réel, non recommandé).
- Limite honnête : la reconnaissance d'un VRCWorld importé sans
  `sdkPrefabId` se fait au nom exact de l'objet (`VRCWorld`, suffixe
  `(n)` toléré) — le GUID du descriptor SDK n'est pas deviné (ADR-0011).
  Renommer un objet quelconque « VRCWorld » le fait donc reconnaître
  comme tel, ce qui est le comportement voulu pour les projets importés.

## Alternatives envisagées

- **Garder deux erreurs mais reconnaître le nom VRCWorld** : rejeté, les
  messages restaient faux sur le modèle SDK (spawn ≠ objet séparé).
- **GUID du VRC Scene Descriptor codé en dur** : rejeté (ADR-0011,
  fragile entre versions/installations du SDK).
- **Supprimer le kind `spawn`** : rejeté, il est sérialisé dans les
  scènes, rooms et prefabs existants ; il désigne désormais le VRCWorld.
