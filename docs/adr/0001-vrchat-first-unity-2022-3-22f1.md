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

## Conséquences

- La map produite a un chemin de publication réel et documenté ; les erreurs VRChat fréquentes sont détectées avant Unity.
- L'éditeur n'est pas un Unity généraliste : pas d'Animator, de terrain, de meshes importés, de C# libre. Assumé et documenté côté utilisateur.
- Un changement de version supportée par VRChat exigera de mettre à jour les constantes, l'export et la documentation ensemble.

## Alternatives envisagées

- **Unity 6 / dernière version** : rejeté, incompatible VRChat.
- **Éditeur 3D générique avec export glTF** : rejeté, aucun chemin direct vers un monde VRChat publiable.
