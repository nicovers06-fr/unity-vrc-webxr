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

## Conséquences

- Rien n'est silencieusement faux : Unity montre exactement ce qui reste à brancher, et les valeurs choisies dans l'éditeur ne sont pas perdues.
- Étape manuelle dans Unity incompressible tant que le SDK n'offre pas de génération hors éditeur ; documentée pas à pas.
- Les composants Unity de base, eux, sont exportés réellement : la scène s'ouvre et se joue avant même le branchement VRChat.

## Alternatives envisagées

- **GUID SDK codés en dur devinés** : rejeté, fragiles entre versions/installations, scènes cassées en silence.
- **Ne rien exporter pour le VRChat** : rejeté, perte des réglages et des emplacements ; le placeholder porte l'intention.
- **Générer un package Unity complet avec le SDK embarqué** : rejeté, redistribution du SDK et maintenance disproportionnées.
