# Créer et gérer un projet

## Nouveau projet : File > New Project…

1. Menu **File > New Project…**.
2. **Nom du projet** : lettres, chiffres et espaces (64 caractères maximum ; les caractères interdits dans un nom de fichier sont retirés automatiquement). Ce nom devient celui de la scène : il s'affiche dans la Hierarchy et sert à l'export (`MonProjet.unity`, `MonProjet-VRChat.zip`, `MonProjet.scene.json`).
3. **Modèle de départ** :
   - **Map VRChat** : scène minimale valide — sol, Spawn Point + VRC Scene Descriptor, lumière directionnelle, caméra, cube, miroir, et un script d'exemple `InteractExample` en TypeScript.
   - **Vide** : caméra + lumière directionnelle seulement, comme une scène Unity neuve. À toi d'ajouter le spawn et le Scene Descriptor (les validations VRChat te le signaleront).
4. Clique sur **Continuer** : un écran de confirmation liste exactement ce qui va se passer. Lis-le, puis **Créer le nouveau projet**.

Ce que fait la création, en toute transparence :

- La scène actuelle est **remplacée** (et, si tu es propriétaire, le projet sauvegardé côté serveur est écrasé).
- Si tu es dans une room, tu la **quittes d'abord** : le nouveau projet n'est jamais diffusé aux autres joueurs.
- Le mode Play est arrêté, la sélection et l'historique Undo/Redo sont réinitialisés.
- Le **Blueprint ID est effacé** : nouveau projet = nouveau monde VRChat.
- Tes **prefabs personnels sont conservés** : ce sont des assets réutilisables.

> Pour garder le travail actuel avant de créer un nouveau projet, annule et exporte-le d'abord : **File > Save As…** (JSON) ou **Builder pour VRChat** (zip).

## New Scene

**File > New Scene** remplace la scène par le modèle Map VRChat par défaut (`SampleScene`), dans le projet courant, sans toucher au Blueprint ID ni aux prefabs. C'est annulable par **Ctrl+Z**.

## Sauvegarder

- **Ctrl+S** (ou File > Save, ou l'icône disquette) : sauvegarde scène, prefabs et Blueprint ID côté serveur — **si tu es propriétaire** (voir [Démarrage](demarrage.md#proprietaire-ou-invite-ou-vit-ton-projet)). En session invité, un message t'explique que la sauvegarde persistée est réservée au propriétaire et que ton travail vit dans la session : exporte en JSON ou en zip pour le conserver.
- La plupart des modifications (objets, scripts, prefabs, préférences) sont aussi persistées automatiquement côté propriétaire, avec un léger délai après chaque changement. Ctrl+S reste le geste « je sauvegarde maintenant » explicite.
- **File > Save As… (JSON de scène)** : télécharge `<NomDuProjet>.scene.json`, la scène complète (objets, composants VRChat, scripts). Réimportable ici même, partageable, versionnable. C'est ta copie de sécurité universelle, propriétaire ou invité.

## Importer une scène

**File > Open Scene… (.unity / .json)**, **Assets > Import New Asset…**, ou le bouton **Import .unity / .json** de l'onglet Project. Deux formats acceptés :

- **JSON de l'éditeur** (`.scene.json` exporté d'ici) : restauration complète, objets, composants VRChat et scripts inclus.
- **Scène Unity `.unity` en YAML texte** (Force Text) : l'éditeur reconstruit les GameObjects, la hiérarchie, les Transforms, les primitives builtin (Cube, Sphere, Capsule, Cylinder, Plane, Quad), les colliders, les lumières et les caméras. Un `.unity` **binaire est refusé** avec un message clair : réexporte ta scène Unity en Force Text (Project Settings > Editor > Asset Serialization = Force Text) puis réimporte-la.

L'import remplace la scène courante et est annulable par **Ctrl+Z**. En multi, l'import est diffusé aux autres joueurs de la room comme toute modification.

## Prefabs personnels

Un prefab est un objet modèle que tu réutilises d'une map à l'autre.

1. Sélectionne un objet, puis **Assets > Create Prefab from Selected** (ou crée-le depuis l'onglet Project). Il apparaît dans **Project > Prefabs** sous le nom de l'objet. Créer un prefab du même nom remplace l'ancien.
2. **Double-clique** un prefab dans Project pour l'instancier dans la scène (il devient la sélection, prêt à placer). Chaque instance est un objet indépendant : la modifier ne modifie pas le prefab.
3. Les prefabs sont sauvegardés avec ton projet côté propriétaire, et conservés quand tu crées un nouveau projet. En session invité, ils vivent dans la session.
4. Suppression : depuis l'onglet Project (ou l'outil WebMCP `delete_prefab`). Les instances déjà posées dans la scène ne sont pas touchées.

Note honnête : un prefab capture **un** GameObject avec ses réglages (Transform, matériau, colliders, composants VRChat, script attaché), pas un sous-arbre entier. Pour un ensemble d'objets, exporte la scène en JSON ou duplique le parent (Ctrl+D duplique aussi les enfants).

## Blueprint ID

Après ton premier Build & Publish dans Unity, le SDK attribue à ton monde un **Blueprint ID** (`wrld_…`). Note-le dans l'onglet **VRChat SDK > Content Manager — Blueprint ID** : il est sauvegardé avec ton projet (propriétaire) pour retrouver ton monde d'une session à l'autre. Un nouveau projet le réinitialise volontairement.

## Undo / Redo

**Ctrl+Z** annule, **Ctrl+Y** (ou Ctrl+Shift+Z) refait — y compris les créations, suppressions, imports, New Scene, et les modifications faites en VR ou par un agent WebMCP. Les glissers de gizmo et les saisies au grip comptent pour une seule étape d'historique. Les modifications reçues des autres joueurs en multi ne polluent pas ton historique.
