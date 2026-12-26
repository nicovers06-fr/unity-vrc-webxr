# Spec 05 — Scripts TypeScript → Udon# et Udon# direct

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/udon.ts` (templates, convertisseur, validation), onglet Scripts dans `client/src/App.tsx`, intégration export dans `client/src/model.ts`. Décision : ADR-0010.

## 1. Modèle

`ScriptAsset { id, name, language: typescript|udonsharp, source }`, stocké dans `SceneData.scripts` : sauvegarde workspace, Undo et synchronisation room incluent les scripts. Attachement : `GameObjectData.scriptId` + composant `vrc.udonBehaviour` (activé automatiquement à l'attachement) ; un script peut être attaché à plusieurs objets ; suppression = détachement automatique. `cleanScriptName` : `[A-Za-z0-9_]` uniquement, préfixe `Script` si commence par un chiffre, extension retirée. Renommage : classe renommée dans la source (regex export class / class).

```mermaid
flowchart TD
    subgraph "Éditeur"
        TS["Script .ts<br/>TypeScript"]
        CS["Script .cs<br/>Udon# direct"]
        CONV["compileTypeScript<br/>sous-ensemble documenté"]
        VAL["validateUdonSharp<br/>contrôles structurels"]
        ATT["Attachement objet<br/>scriptId + Udon Behaviour"]
    end
    TS --> CONV
    CS --> VAL
    CONV -->|ok| OUT["Assets/Scripts/&lt;Classe&gt;.cs + .meta<br/>GUID stable, référencé par la scène"]
    VAL -->|ok| OUT
    CONV -->|erreurs| ERR[".source.txt + ERREURS.txt<br/>jamais de C# faux"]
    VAL -->|erreurs| ERR
    ATT --> OUT
    OUT --> UNITY["Unity + SDK Worlds<br/>génération programme UdonSharp,<br/>compilation Udon finale"]
```

## 2. Convertisseur TypeScript (`compileTypeScript`)

Convertisseur ligne à ligne, conscient de la profondeur d'accolades (membres de classe au niveau 1, corps de méthode ≥ 2). Sortie : usings UdonSharp/UnityEngine/VRC.SDKBase/VRC.Udon + en-tête « généré, ne pas éditer » + classe.

Supporté :

- `export class Nom extends UdonSharpBehaviour` unique (accolade même ligne ou suivante) ; commentaires avant/après classe tolérés.
- Champs `[public|private|protected] [readonly] nom: Type [= init];` ; défaut public ; `// @UdonSynced` ou `@UdonSynced` sur la ligne précédente → `[UdonSynced]`.
- Méthodes `[modificateur] nom(params typés) [: Type] {` (une ligne ou multi-lignes) ; événements VRChat connus (24 : Interact, OnPlayer*, OnPickup*, OnOwnershipTransferred, OnDeserialization, OnPostSerialization, OnVideo*, OnStation*) → `public override` ; Start/Update sans modificateur ; autres méthodes `public` par défaut.
- Types : number/float→float, int, double, string, boolean/bool→bool, void, Vector3/2, Quaternion, Color, GameObject, Transform, AudioSource, Renderer, Material, Collider, Rigidbody, Light, Camera, VRCPlayerApi, UdonBehaviour, object, tableaux `T[]` récursifs.
- Corps : déclarations locales typées ou `var`, `for` classique (compteur forcé `int`), `for…of` → `foreach (var … in …)`, if/else/while transmis, expressions converties : template literals → `$"…"`, `===/!==` → `==/!=`, `console.log` → `Debug.Log`, `Math.` → `Mathf.`.
- Avertissement si nom de classe ≠ nom de script (fichier = classe).

Refusé explicitement (erreur française + ligne, liste `UNSUPPORTED`) : import ; export autre que class ; async/await ; fléchées ; fonctions libres ; interface/type/enum ; map/filter/forEach/reduce/find/some/every ; spread ; Promise/Map/Set ; console.warn/error/info/debug ; génériques ; typeof/instanceof ; `?.`. Plus : héritage ≠ UdonSharpBehaviour, paramètre sans type, type inconnu (message listant les types supportés), membre illisible, accolades déséquilibrées, contenu hors classe, classe absente/non fermée.

`CompileResult { ok, className, fileName, csharp|null, issues[{line, level, message}] }` ; `ok=false` ⇒ `csharp=null`.

## 3. Validation Udon# direct (`validateUdonSharp`)

Aucune compilation C# navigateur. Contrôles : classe présente et `: UdonSharpBehaviour` (erreurs), `using UdonSharp;` / `using UnityEngine;` (avertissements), équilibre d'accolades hors chaînes/commentaires (erreur), classe ≠ nom de script (avertissement, fichier = classe). OK ⇒ source exportée telle quelle (newline final garanti).

## 4. Intégration

- Onglet Scripts : liste avec état d'erreur, création depuis templates (`TS_TEMPLATE` / `CS_TEMPLATE`, nom substitué), édition textarea avec numéros de ligne et Tab = 2 espaces, erreurs affichées au-dessus du code, aperçu C# généré / validation, attachement par menu déroulant, détachement, suppression.
- Validations VRChat : issues de chaque script intégrées (fichier + ligne) ; script attaché introuvable = erreur ; Udon Behaviour sans script = avertissement.
- Export : voir spec 02 §4. GUID script `guidFrom("script:<Classe>")` partagé entre `.meta` et référence scène.
- WebMCP : `list_scripts`, `get_script`, `create_script`, `update_script`, `delete_script`, `attach_script`, `compile_script` (readOnly).

## 5. Limites connues

- Convertisseur syntaxique, pas un compilateur TypeScript : pas d'inférence, pas de résolution de noms, expressions transmises telles quelles après conversions listées ; une erreur de type C# peut n'apparaître qu'à la compilation Unity.
- Héritage entre scripts utilisateur impossible (contrainte UdonSharp).
- La compilation Udon finale et les champs publics se valident dans Unity + SDK, pour les deux langages.
