# ADR-0011 — Composants VRChat exportés en placeholders documentés

Statut : accepté. Spec associée : [02 — Export VRChat](../specs/02-export-vrchat.md).

## Contexte

Les composants du VRChat SDK Worlds (VRC_SceneDescriptor, VRC_Pickup, VRC_Station, mirrors, portals, UdonBehaviour…) sont des scripts du SDK, identifiés par leurs GUID d'assets dans un projet Unity donné. Hors Unity, l'éditeur ne peut ni les générer fidèlement ni garantir leurs GUID/champs sérialisés entre versions du SDK. Prétendre exporter de « vrais » composants VRChat produirait des scènes cassées ou silencieusement fausses.

## Décision

Exporter chaque composant VRChat en **placeholder documenté** : MonoBehaviour à l'emplacement exact de l'objet, `m_Script` GUID zéro (script manquant visible dans Unity), commentaire nommant le composant SDK à brancher et reportant les champs réglés dans l'éditeur (capacity, respawn, proximity, orientation…). Le README du zip guide le remplacement composant par composant. Exception : Udon Behaviour avec script attaché référence le vrai `.cs` exporté (GUID stable de son `.meta`), le SDK générant le programme UdonSharp.

```mermaid
flowchart LR
    subgraph "Éditeur"
        V["Composant VRChat réglé<br/>(ex. Pickup proximity 0,2)"]
    end
    subgraph "Zip exporté"
        P["MonoBehaviour placeholder<br/>GUID zéro + champs en commentaires"]
        SC["Assets/Scripts/*.cs<br/>(si script attaché)"]
    end
    subgraph "Unity + SDK"
        R["Vrai composant SDK<br/>branché à la main, champs reportés"]
    end
    V --> P --> R
    V --> SC --> R
```

## Structure de données : des composants VRC au placeholder

Côté éditeur, les composants VRChat sont les champs de `VrcComponents` sur chaque `GameObjectData` (ADR-0001). À l'export (`client/src/model.ts`), chaque composant actif devient une entrée intermédiaire `{name, fields, scriptGuid?}`, rendue en document YAML `MonoBehaviour` (`!u!114`) rattaché au GameObject, avec ses propres `fileID`.

```mermaid
classDiagram
    class VrcComponents {
        +SceneDescriptor sceneDescriptor — enabled, capacity, respawnHeight
        +Pickup pickup — enabled, proximity, orientation
        +boolean objectSync, station, mirror, videoPlayer, portalMarker
        +boolean audioSource, spatialAudio, avatarPedestal, uiShape, udonBehaviour
        +ObjectPool objectPool — enabled, poolSize
        +boolean playerObject, enablePersistence, urlInputField
        +PlacementZone placementZone — enabled, 4 permissions
        +Billboard billboard — enabled, facing, allowTilt, smoothing
        +boolean velocityTracker, cameraDolly
        +PhysBone physBone — enabled, pull, spring, gravity, allowGrabbing, allowCollision
        +PhysBoneCollider physBoneCollider — enabled, shape, radius, height
        +boolean physBoneRoot
        +Contact contactSender, contactReceiver — enabled, shape, radius, tags
        +Constraint constraint — enabled, type, weight
        +boolean canvas
        +TextMeshPro textMeshPro — enabled, text, fontSize
        +Animator animator — enabled, controller
        +ParticleSystem particleSystem — enabled, rate, maxParticles
        +CanvasScaler canvasScaler — enabled, uiScaleMode, scaleFactor, referenceWidth/Height
        +boolean graphicRaycaster
        +UiButton uiButton — enabled, text, interactable, normalColor
        +UiToggle uiToggle — enabled, label, isOn, interactable
        +UiSlider uiSlider — enabled, minValue, maxValue, value, wholeNumbers, interactable
        +UiInputField uiInputField — enabled, placeholder, text, characterLimit, interactable
        +UiText uiText — enabled, text, fontSize, alignment, color
        +UiImage uiImage — enabled, color, preserveAspect, raycastTarget
        +LayoutGroup layoutGroup — enabled, type, spacing, padding
        +ContentSizeFitter contentSizeFitter — enabled, horizontalFit, verticalFit
        +ScrollRect scrollRect — enabled, horizontal, vertical, movementType, scrollSensitivity
        +UiDropdown uiDropdown — enabled, options, value, interactable
    }
    class VrcComponentCatalog {
        +42 entrées — clé, label, groupe, description
        +fields — réglages typés de l Inspector
        +exportName, exportNote — placeholder à brancher
    }
    class VrcDoc {
        +string name — nom du composant SDK à brancher
        +string fields — champs réglés et consignes, en commentaires YAML
        +string scriptGuid — optionnel, UdonBehaviour avec script uniquement
    }
    class MonoBehaviourPlaceholder {
        +number fileID — alloué dans la plage de l objet, 100000 + i fois 100
        +number m_GameObject — fileID du GameObject porteur
        +string m_Script — fileID 11500000, guid zéro ou GUID du script, type 3
        +string commentaire — PLACEHOLDER VRChat, nom et champs reportés
    }
    VrcComponents "1" --> "0..42" VrcDoc : un par composant actif
    VrcComponentCatalog --> VrcDoc : pilote menus, Inspector, export, WebMCP
    VrcDoc "1" --> "1" MonoBehaviourPlaceholder : rendu YAML
    note for VrcDoc "scriptGuid présent seulement pour UdonBehaviour avec script attaché : GUID dérivé du .cs exporté, voir ADR-0010. Sinon GUID zéro, script manquant visible dans Unity."
```

Correspondance composant → placeholder → données reportées dans `fields` :

| Champ `vrc` | Placeholder `name` | Données reportées |
| --- | --- | --- |
| `sceneDescriptor.enabled` | `VRC_SceneDescriptor` | `capacity`, `respawnHeightY`, `spawns` = fileID du Transform porteur |
| `objectSync` | `VRC_ObjectSync` | consigne de synchronisation |
| `pickup.enabled` | `VRC_Pickup` | `proximity`, `orientation` (Any/Grip/Gun et valeurs SDK 0/1/2), prérequis ObjectSync + Rigidbody + Collider |
| `station` | `VRC_Station` | réglages Player Mobility / Enter-Exit à faire dans Unity |
| `mirror` | `VRC_MirrorReflection` | layer MirrorReflection, Reflect Layers à régler |
| `videoPlayer` | `VRC_VideoPlayer / ProTV (placeholder)` | import ProTV ou VRC Video Player à brancher |
| `portalMarker` | `VRC_PortalMarker` | World ID à renseigner dans Unity |
| `audioSource` | `VRC_AudioSource` | AudioSource Unity + spatialisation SDK |
| `spatialAudio` | `VRC_SpatialAudioSource` | Gain / Near / Far / Volumetric Radius à régler |
| `avatarPedestal` | `VRC_AvatarPedestal` | Avatar ID (blueprint) à renseigner |
| `uiShape` | `VRC_UIShape` | Canvas interactif au laser VRChat |
| `udonBehaviour` + `scriptId` | `UdonBehaviour — script <ClassName>.cs (…)` | chemin du script, GUID réel du `.meta`, génération du programme par le SDK |
| `udonBehaviour` sans script | `UdonBehaviour (placeholder)` | aucun C# arbitraire, attacher un script ou créer le programme dans Unity |

Depuis l'élargissement du catalogue (42 prêts à poser, 42 composants), la correspondance n'est plus codée en dur : `VRC_COMPONENT_CATALOG` (`model.ts`) est la source unique — menus Component/Add Component (avec recherche), sections Inspector génériques, placeholders d'export et énumération WebMCP `set_vrc_component` en dérivent. Chaque composant à réglages (objectPool, placementZone, billboard, physBone, physBoneCollider, contacts, constraint, textMeshPro, animator, particleSystem, en plus de sceneDescriptor/pickup) reporte ses champs dans le placeholder ; les réglages sans équivalent éditeur (World ID, Avatar ID, sources de constraint, mobilité de station…) restent côté Unity, nommés dans la consigne. Noms vérifiés dans la documentation SDK Worlds (Scene Components, Common Components, PlayerObject, External URLs) ; écartés explicites car non-composants : `VRCImageDownloader`/`VRCStringDownloader`, `VRCGraphics`, `VRCJSON` (classes d'API Udon), VRC Animator Play Audio/Layer Control/Tracking Control/Locomotion Control (state behaviours d'avatar), Network ID (attribué par l'utilitaire SDK). Rétrocompatibilité : `normalizeVrc` fusionne les défauts des nouveaux champs dans les anciens projets/rooms/prefabs. Test : `client/test-catalog.ts` (création des 42 prêts à poser, 42 composants sur un cube, placeholders + réglages reportés, validations, ancien JSON).

Même principe pour les **prefabs officiels du SDK Worlds** (`SDK_PREFABS`, 9 fichiers de `com.vrchat.worlds` sous `Samples/UdonExampleScene/Prefabs`, liste de la doc officielle « SDK Prefabs ») : l'instance éditeur est un placeholder marqué `sdkPrefabId`, l'export `.unity` porte un placeholder « Prefab SDK VRChat — <fichier> » et le README référence le chemin d'origine à glisser dans Unity — aucune copie du prefab SDK n'est générée ni redistribuée.

## Conséquences

- Rien n'est silencieusement faux : Unity montre exactement ce qui reste à brancher, et les valeurs choisies dans l'éditeur ne sont pas perdues.
- Étape manuelle dans Unity incompressible tant que le SDK n'offre pas de génération hors éditeur ; documentée pas à pas.
- Les composants Unity de base, eux, sont exportés réellement : la scène s'ouvre et se joue avant même le branchement VRChat.

## Alternatives envisagées

- **GUID SDK codés en dur devinés** : rejeté, fragiles entre versions/installations, scènes cassées en silence.
- **Ne rien exporter pour le VRChat** : rejeté, perte des réglages et des emplacements ; le placeholder porte l'intention.
- **Générer un package Unity complet avec le SDK embarqué** : rejeté, redistribution du SDK et maintenance disproportionnées.
