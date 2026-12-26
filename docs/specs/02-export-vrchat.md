# Spec 02 — Export VRChat

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/model.ts` (`buildUnityExport`, `validateVRChat`, `vrcBudgets`, `zipFiles`), onglet VRChat SDK dans `client/src/App.tsx`, compilation scripts `client/src/udon.ts` (spec 05).

## 1. Principe

VRChat-first : l'éditeur prépare une map prête à builder ; **Build & Publish obligatoirement dans Unity + SDK Worlds**. Référence figée : Unity 2022.3.22f1, SDK Worlds 3.10.7, portée par `ProjectSettings/ProjectVersion.txt` du zip et l'UI. Les composants Unity de base sont exportés réellement en YAML ; les composants VRChat sont des placeholders documentés (ADR-0011), sauf Udon Behaviour avec script attaché qui référence le vrai `.cs`.

```mermaid
flowchart TD
    A["Scène courante<br/>(objets + scripts)"] --> B{"validateVRChat<br/>plateforme PC/Quest"}
    B -->|"erreurs bloquantes"| C["Boutons Build désactivés<br/>liste ✕ / ⚠ dans l'onglet SDK"]
    B -->|"aucune erreur"| D["buildUnityExport(scene)"]
    D --> E["Assets/Scenes/&lt;nom&gt;.unity<br/>YAML Force Text + .meta"]
    D --> F["Assets/Materials/Mat_*.mat<br/>+ .meta (GUID stables)"]
    D --> G["Assets/Scripts/*.cs<br/>TS converti / Udon# direct<br/>ou .source.txt + ERREURS.txt"]
    D --> H["ProjectSettings/ProjectVersion.txt<br/>README-VRChat.md<br/>&lt;nom&gt;.scene.json"]
    E & F & G & H --> I["zipFiles : zip stored<br/>sans compression, CRC32 maison"]
    I --> J["Téléchargement<br/>&lt;nom&gt;-VRChat.zip"]
    J --> K["Unity 2022.3.22f1 + SDK Worlds<br/>brancher placeholders,<br/>Build & Test, Build & Publish"]
```

## 2. Validations (`validateVRChat`)

Entrée : scène + plateforme `pc|quest`. Sortie : liste `{level: error|warning, message}` en français, affichée dans l'onglet SDK et renvoyée par l'outil WebMCP `validate_vrchat`. Seuls les objets **actifs** comptent.

Erreurs bloquantes :

- aucun Spawn Point actif ;
- aucun VRC Scene Descriptor actif ;
- script attaché introuvable dans le projet ;
- toute erreur de compilation de script (préfixée fichier + ligne).

Avertissements :

- plus d'un Scene Descriptor ;
- lumières temps réel (Point/Spot) > 8 (PC) ou > 2 (Quest) ;
- Quest : triangles estimés > 250 000 ; matériaux > 30 ;
- sources audio (audioSource ou spatialAudio) > 16 ;
- mesh sans collider (sauf mirror/video) ;
- pickup sans objectSync ; pickup sans rigidbody ;
- miroir hors layer MirrorReflection ;
- Udon Behaviour sans script ;
- avertissements de scripts.
- Aucun problème : un avertissement « prête à builder » (jamais une liste vide).

## 3. Budgets (`vrcBudgets`)

Estimation locale, rang réel calculé par le SDK au build. Triangles par type actif : cube/chair 12, quad/mirror/video 2, plane 200, sphere 760, capsule 720, cylinder/pedestal 224. Matériaux : nombre de `materialName` distincts parmi les mesh actifs (`Mat_<hex>_r<roughness% >_m<metalness%>`). Lumières temps réel, sources audio, pickups comptés. Rang : Excellent/Good/Medium/Poor selon fractions des limites (PC : 1 000 000 triangles, 100 matériaux ; Quest : 250 000, 30).

## 4. Contenu du zip (`buildUnityExport`)

- **Scène `.unity`** : en-tête YAML 1.1 + tag Unity ; RenderSettings, LightmapSettings, NavMeshSettings par défaut ; par objet : GameObject (layer par index, tag, actif), Transform (position, quaternion depuis degrés XYZ, échelle, enfants/parent), MeshFilter (mesh builtin : cube 10202, sphere 10207, capsule 10208, cylinder 10206, plane 10209, quad/mirror/video 10210, pedestal 10206, chair 10202), MeshRenderer (matériau par GUID), Collider (classes 65/135/136, isTrigger), Rigidbody (masse, gravité, kinematic), Light (type, couleur, intensité, portée, angle), Camera + AudioListener (FOV). fileID stables : base `100000 + index*100`.
- **Placeholders VRChat** : MonoBehaviour `!u!114`, `m_Script` GUID zéro (sauf script attaché : GUID du `.cs`), commentaire « PLACEHOLDER VRChat » + champs réglés en commentaires (capacity/respawnHeightY/spawns, proximity/orientation Any/Grip/Gun, notes par composant).
- **Matériaux `.mat`** : shader Standard builtin, `_Color`, `_Glossiness = 1 − roughness`, `_Metallic`. GUID déterministe (hash FNV-like `guidFrom`) depuis le nom : stable entre exports du même contenu.
- **Scripts** : `Assets/Scripts/<Classe>.cs` + `.meta` (GUID `guidFrom("script:<Classe>")`) si compilation OK ; sinon `<nom>.<ts|cs>.source.txt` + `<nom>.ERREURS.txt`. Jamais de C# faux.
- **`README-VRChat.md`** : étapes d'import personnalisées (nom de scène, nom du spawn, liste des scripts et leur état), limites honnêtes.
- **`<nom>.scene.json`** : round-trip éditeur.
- **Zip** : format stored (sans compression), CRC32 implémenté localement, noms UTF-8 ; aucune dépendance.

## 5. Parcours Unity attendu

Projet Worlds via Creator Companion (Unity 2022.3.22f1, SDK 3.10.7) → copier Assets/Scenes+Materials+Scripts avec `.meta` → ouvrir la scène → remplacer chaque placeholder par le composant SDK homonyme et reporter les champs → vérifier programmes UdonSharp et champs publics → matériaux/lightmap → Control Panel : Build & Test puis Build & Publish (privé d'abord, Trust Rank requis) → noter le Blueprint ID dans l'éditeur.

## 6. Limites connues

- Aucun asset externe (mesh, texture, prefab Unity, Animator) ; primitives builtin uniquement.
- Layers par index selon la liste éditeur ; projet Unity différent = réassignation manuelle.
- Éclairage non baké ; NavMesh/RenderSettings par défaut.
- Estimation de rang approximative (pas de draw calls réels, pas d'occlusion).
- Le zip n'est pas un package Unity (`.unitypackage`) : copie de dossiers manuelle, guidée par le README.
