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
    VrcComponents "1" --> "0..12" VrcDoc : un par composant actif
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

Seuls `sceneDescriptor` et `pickup` portent des réglages numériques dans le modèle ; les autres composants sont des booléens, leurs réglages fins (World ID, Avatar ID, mobilité…) restant côté Unity, nommés dans `fields` pour ne pas être oubliés.

## Conséquences

- Rien n'est silencieusement faux : Unity montre exactement ce qui reste à brancher, et les valeurs choisies dans l'éditeur ne sont pas perdues.
- Étape manuelle dans Unity incompressible tant que le SDK n'offre pas de génération hors éditeur ; documentée pas à pas.
- Les composants Unity de base, eux, sont exportés réellement : la scène s'ouvre et se joue avant même le branchement VRChat.

## Alternatives envisagées

- **GUID SDK codés en dur devinés** : rejeté, fragiles entre versions/installations, scènes cassées en silence.
- **Ne rien exporter pour le VRChat** : rejeté, perte des réglages et des emplacements ; le placeholder porte l'intention.
- **Générer un package Unity complet avec le SDK embarqué** : rejeté, redistribution du SDK et maintenance disproportionnées.
