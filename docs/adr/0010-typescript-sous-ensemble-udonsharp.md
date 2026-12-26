# ADR-0010 — TypeScript → Udon# par sous-ensemble documenté, refus explicite

Statut : accepté. Spec associée : [05 — Scripts](../specs/05-scripts-ts-udon.md).

## Contexte

Le propriétaire veut écrire des scripts en TypeScript convertis en Udon# à la compilation (export), **et** des scripts Udon# directs. UdonSharp est un C# fortement restreint (pas d'async, pas de génériques libres, pas d'héritage entre scripts…). Un transpileur TypeScript complet vers UdonSharp est hors de portée raisonnable ; une conversion approximative produirait du C# silencieusement faux, découvert seulement dans Unity.

## Décision

Convertisseur maison sur un **sous-ensemble honnête et documenté** (classe unique `UdonSharpBehaviour`, champs typés, méthodes et événements VRChat, if/for/while, types Unity/VRChat listés, conversions d'expressions énumérées). Toute construction hors sous-ensemble = **erreur française avec numéro de ligne** et aucun C# émis ; à l'export, source + rapport `ERREURS.txt` à la place du `.cs`. L'Udon# direct coexiste dans le même panneau, exporté tel quel après validation structurelle, pour tout ce que le sous-ensemble ne couvre pas. Compilation Udon finale dans Unity + SDK, assumée et documentée.

## Structure de données : script, attachement, programme généré

Types dans `client/src/udon.ts`, attachement et export dans `client/src/model.ts`. Un script est un asset de la scène (`SceneData.scripts`, ADR-0001) ; aucun GUID n'est stocké, il est dérivé du nom de classe à l'export.

```mermaid
classDiagram
    class ScriptAsset {
        +string id — référencé par GameObjectData.scriptId
        +string name — nom de classe et de fichier, sans extension
        +string language — typescript ou udonsharp
        +string source — source complète, .ts ou .cs
    }
    class GameObjectData {
        +string scriptId — null si aucun script attaché
        +VrcComponents vrc — udonBehaviour active l export du comportement
    }
    class CompileResult {
        +boolean ok — false dès qu une erreur est émise
        +string className — classe détectée ou nom du script
        +string fileName — ClassName.cs
        +string csharp — C# généré ou direct, null si erreur
        +List~ScriptIssue~ issues
    }
    class ScriptIssue {
        +number line — 1-based, 0 pour le fichier entier
        +string level — error ou warning
        +string message — français, construction refusée nommée
    }
    class ExportedScript {
        +string csPath — Assets/Scripts/ClassName.cs
        +string metaPath — Assets/Scripts/ClassName.cs.meta
        +string guid — dérivé, guidFrom script:ClassName, stable entre exports
        +string sourcePath — en erreur : Nom.ts.source.txt ou Nom.cs.source.txt
        +string errorReportPath — en erreur : Nom.ERREURS.txt, aucun .cs émis
    }
    class UdonBehaviourPlaceholder {
        +string m_ScriptGuid — GUID du .cs exporté si script attaché, zéro sinon
        +string fields — chemin du script et consignes en commentaires
    }
    ScriptAsset "1" --> "1" CompileResult : compileScript
    CompileResult "1" *-- "0..*" ScriptIssue : issues
    GameObjectData "0..*" --> "0..1" ScriptAsset : scriptId
    CompileResult "1" --> "0..1" ExportedScript : si ok
    ExportedScript "1" --> "0..*" UdonBehaviourPlaceholder : guid référencé par chaque objet attaché
    note for ScriptAsset "typescript : converti par compileTypeScript. udonsharp : validé structurellement puis exporté tel quel."
```

Points de structure à retenir :

- **Source unique de vérité** : `ScriptAsset.source` ; le C# n'existe qu'en résultat de compilation (`CompileResult.csharp`), recalculé à l'export et à l'affichage, jamais persisté. Corriger la source suffit, aucun artefact dérivé à invalider.
- **GUID déterministe** : `guidFrom("script:" + className)` (hachage maison 32 hex) écrit dans le `.meta` et référencé par le `m_Script` du placeholder UdonBehaviour de chaque objet attaché (ADR-0011) ; réexporter ne casse pas les références déjà importées dans Unity, tant que le nom de classe ne change pas.
- **Attachement séparé du comportement** : `scriptId` désigne le script, `vrc.udonBehaviour` décide de l'export du composant ; un script attaché sans Udon Behaviour actif reste dans la scène et le zip, sans être branché à l'objet.
- **Erreur = pas de `.cs`** : `ok: false` produit source + `ERREURS.txt` (ligne et message de chaque `ScriptIssue`) à la place du programme, et le placeholder retombe sur le GUID zéro documenté.

## Conséquences

- L'utilisateur sait immédiatement, dans l'éditeur, ce qui passera ou non, et quoi écrire à la place.
- Le sous-ensemble couvre les interactions courantes (Interact, triggers, compteurs, stations, vidéo…) ; les besoins avancés basculent en Udon# direct sans changer d'outil.
- Le convertisseur est syntaxique : certaines erreurs de type ne surgiront qu'à la compilation Unity. Limite documentée.

## Alternatives envisagées

- **Transpilation via le compilateur TypeScript complet** : rejeté, l'écart sémantique TS → UdonSharp reste entier ; la complexité ne supprime pas les refus nécessaires.
- **Conversion best-effort silencieuse** : rejeté, C# faux découvert tard, contraire à la règle « jamais de faux silencieux » du projet.
- **Udon# direct uniquement** : rejeté, le TypeScript est la demande explicite du propriétaire.
