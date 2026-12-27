# ADR-0001 — VRChat-first, référence Unity 2022.3.22f1 / SDK Worlds 3.10.7

Statut : accepté. Spec associée : [02 — Export VRChat](../specs/02-export-vrchat.md).

## Contexte

L'éditeur produit des maps destinées à VRChat : c'est le but principal du projet, énoncé par le propriétaire. VRChat impose ses versions d'outils via le Creator Companion : Unity **2022.3.22f1** et VRChat SDK Worlds **3.10.7** au moment du projet. Unity 6 n'est pas supporté par VRChat. Un éditeur « Unity générique » produirait des scènes incompatibles ou trompeuses (composants, layers, budgets).

## Décision

Aligner tout le produit sur la référence VRChat, figée en constantes (`UNITY_REFERENCE_VERSION`, `VRC_SDK_WORLDS_VERSION` dans `client/src/model.ts`) :

- UX et vocabulaire Unity 2022.3 (menus, Hierarchy, Inspector, Control Panel SDK) ;
- objets et composants VRChat de première classe (spawn + Scene Descriptor, mirror, pickup, station, portal, pedestal, ProTV, Udon) ;
- validations et budgets VRChat PC/Quest en continu ;
- export YAML compatible Force Text, `ProjectVersion.txt` aligné, README d'import guidant vers le projet Worlds du Creator Companion ;
- scripts en UdonSharp (le seul code accepté par VRChat), jamais de C# arbitraire.

## Structure de données : modèle de scène

Le modèle est défini dans `client/src/model.ts` (scripts dans `client/src/udon.ts`, prefabs dans `client/src/App.tsx`). Il est sérialisé tel quel en JSON : snapshot de room et `workspace_state.scene_json` (ADR-0002), message `scene` du DataChannel (ADR-0005), export/import JSON. La hiérarchie est une liste plate : chaque objet pointe vers son parent par `parentId`, les enfants se déduisent par balayage.

```mermaid
classDiagram
    class SceneData {
        +string name — nom du projet et de la scène
        +List~GameObjectData~ objects — liste plate, hiérarchie par parentId
        +List~ScriptAsset~ scripts — scripts du projet, voir ADR-0010
    }
    class GameObjectData {
        +string id — go-… unique, stable entre sauvegardes
        +string name — unique dans la scène à la création
        +string parentId — id du parent, null si racine
        +boolean active
        +Kind kind — type d objet, voir note
        +Vec3 pos — position locale [x, y, z]
        +Vec3 rot — rotation locale en degrés, ordre XYZ
        +Vec3 scale — échelle locale
        +string color — matériau : couleur hex
        +number roughness — matériau, 0 à 1
        +number metalness — matériau, 0 à 1
        +string collider — none, box, sphere ou capsule
        +boolean isTrigger
        +Rigidbody rigidbody
        +string tag — Untagged, Respawn, MainCamera…
        +string layer — layer VRChat, Default, MirrorReflection…
        +LightSettings light — réglages si kind lumière
        +number cameraFov — si kind camera
        +VrcComponents vrc — composants VRChat, voir ADR-0011
        +string scriptId — script attaché, null si aucun
    }
    class Rigidbody {
        +boolean enabled
        +number mass
        +boolean gravity
        +boolean kinematic
    }
    class LightSettings {
        +number intensity
        +number range
        +number angle — spot uniquement
        +string color — hex
    }
    class VrcComponents {
        +SceneDescriptor sceneDescriptor
        +Pickup pickup
        +boolean objectSync
        +boolean station
        +boolean mirror
        +boolean videoPlayer
        +boolean portalMarker
        +boolean audioSource
        +boolean spatialAudio
        +boolean avatarPedestal
        +boolean uiShape
        +boolean udonBehaviour
    }
    class SceneDescriptor {
        +boolean enabled
        +number capacity — défaut 16
        +number respawnHeight — défaut -10
    }
    class Pickup {
        +boolean enabled
        +number proximity — défaut 0.2
        +string orientation — Any, Grip ou Gun
    }
    class ScriptAsset {
        +string id
        +string name — nom de classe et de fichier
        +string language — typescript ou udonsharp
        +string source — code source complet
    }
    class Prefab {
        +string name — clé unique, Assets/Prefabs/Nom.prefab
        +GameObjectData data — copie profonde de l objet source
    }
    SceneData "1" *-- "0..*" GameObjectData : objects
    SceneData "1" *-- "0..*" ScriptAsset : scripts
    GameObjectData "0..1" o-- "0..*" GameObjectData : parentId vers enfants
    GameObjectData "1" *-- "1" Rigidbody : rigidbody
    GameObjectData "1" *-- "1" LightSettings : light
    GameObjectData "1" *-- "1" VrcComponents : vrc
    GameObjectData "0..*" --> "0..1" ScriptAsset : scriptId
    VrcComponents "1" *-- "1" SceneDescriptor : sceneDescriptor
    VrcComponents "1" *-- "1" Pickup : pickup
    Prefab "1" *-- "1" GameObjectData : data
    note for GameObjectData "Kind (53) : base Unity empty, cube, sphere, capsule, cylinder, plane, quad, dirLight, pointLight, spotLight, camera + 42 prêts à poser VRChat (READY_TO_PLACE_GROUPS : spawn, mirror, video, portal, pedestal, chair, interactButton, door, teleportPad, teleportDestination, respawnZone, launchPad, movingPlatform, pickupProp, objectPoolSpawner, textPanel, billboardSign, imageFrame, urlInputPanel, bigVideoScreen, audioZone, placementZoneBox, sofa, bed, table, stairs, wall, floor, ceiling, ramp, barrier, decorativeLight, uiCanvas, uiPanel, uiButton, uiToggle, uiSlider, uiInputField, uiText, uiImage, uiScrollView, uiDropdown). Vec3 = [number, number, number]."
```

Choix portés par cette structure :

- **Un seul objet plat par GameObject**, transform, matériau, collider, rigidbody, lumière et composants VRChat en champs, plutôt qu'un graphe de composants générique : l'Inspector, les validations VRChat et l'export YAML lisent les mêmes champs, sans registre de types.
- **Matériau en ligne** (`color`/`roughness`/`metalness`) : à l'export, les objets partageant le même triplet partagent un seul `.mat` dédupliqué (`Mat_<hex>_r<…>_m<…>`).
- **`vrc` toujours présent**, tout à `false` par défaut : activer un composant VRChat est un booléen (plus les réglages de `sceneDescriptor` et `pickup`), ce qui rend les validations et les placeholders d'export exhaustifs par construction (ADR-0011).
- **Scripts dans la scène** : sauvegarde workspace et synchronisation de room les transportent comme les objets ; l'attachement est une référence `scriptId`, plusieurs objets peuvent partager un script (ADR-0010).
- **Prefab = copie d'un `GameObjectData`** sous un nom, hors scène (`prefabs_json`, ADR-0002) : l'instanciation clone la copie avec un nouvel `id` et le `parentId` choisi ; les enfants de l'objet source ne sont pas embarqués.

## Conséquences

- La map produite a un chemin de publication réel et documenté ; les erreurs VRChat fréquentes sont détectées avant Unity.
- L'éditeur n'est pas un Unity généraliste : pas d'Animator, de terrain, de meshes importés, de C# libre. Assumé et documenté côté utilisateur.
- Un changement de version supportée par VRChat exigera de mettre à jour les constantes, l'export et la documentation ensemble.

## Alternatives envisagées

- **Unity 6 / dernière version** : rejeté, incompatible VRChat.
- **Éditeur 3D générique avec export glTF** : rejeté, aucun chemin direct vers un monde VRChat publiable.
