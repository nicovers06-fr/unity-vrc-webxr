# Spec 05 — Scripts TypeScript → Udon# et Udon# direct

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/udon.ts` (templates, convertisseur, validation), onglet Scripts dans `client/src/App.tsx`, coloration syntaxique dans `client/src/highlight.ts` (tokenizer maison sans dépendance, grammaires TypeScript et Udon#) + `client/src/ScriptEditor.tsx` (textarea transparent sur couche colorée alignée, complétion/hover/signature via `client/src/udonAssist.ts`), clone VS Code dans `vscode/index.html` (export de l'espace « Clone de VS Code » + section d'intégration) avec protocole d'aller-retour dans `client/src/vscodeSync.ts`, définitions C# générées (`scripts/generate-udon-types.mjs`, `vscode/UdonSharp.cs`, `client/src/udonCatalog.generated.ts`), simulation Play (`client/src/playSim.ts`), intégration export dans `client/src/model.ts`. Décisions : ADR-0010, ADR-0014, ADR-0018, ADR-0019.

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

Aucune compilation C# navigateur. Contrôles : classe présente et `: UdonSharpBehaviour` (erreurs), `using UdonSharp;` / `using UnityEngine;` (avertissements), équilibre d'accolades hors chaînes/commentaires (erreur), classe ≠ nom de script (avertissement, fichier = classe), plus le contrôle conservateur des noms du catalogue C# (`checkCSharp`, §4) en **avertissements non bloquants**. OK ⇒ source exportée telle quelle (newline final garanti).

## 4. Intégration

- Onglet Scripts : liste avec état d'erreur, création depuis templates (`TS_TEMPLATE` / `CS_TEMPLATE`, nom substitué), édition avec **coloration syntaxique** TypeScript et Udon# (`tokenizeScriptSyntax` : mots-clés, contrôle, types primitifs/Unity/VRChat, namespaces `using`, classes, méthodes, propriétés, chaînes dont interpolées/verbatim/brutes C# et template literals TS, regex TS, nombres, commentaires, décorateurs `@UdonSynced`, attributs `[UdonSynced]`, constantes, préprocesseur C# ; invariant testé par `client/test-highlight.ts` : concaténation des jetons = source exacte, condition de l'alignement), numéros de ligne synchronisés au scroll (rouges sur les lignes en erreur), ligne courante surlignée, Tab = 2 espaces / indentation multi-lignes, Maj+Tab = désindentation, Entrée = indentation conservée (+1 niveau après `{[(`, accolade fermante repoussée), erreurs affichées au-dessus du code, aperçu C# généré coloré en grammaire Udon# / validation, attachement par menu déroulant, détachement, suppression. Bascule `.ts` ↔ `.cs` = grammaire du langage du script sélectionné. Aucune dépendance ajoutée.
- Validations VRChat : issues de chaque script intégrées (fichier + ligne) ; script attaché introuvable = erreur ; Udon Behaviour sans script = avertissement.
- Export : voir spec 02 §4. GUID script `guidFrom("script:<Classe>")` partagé entre `.meta` et référence scène.
- WebMCP : `list_scripts`, `get_script`, `create_script`, `update_script`, `delete_script`, `attach_script`, `compile_script` (readOnly), `open_vscode` (consequential).
- **Clone VS Code** (`vscode/index.html`, servi par le standalone sur `/vscode`, inclus au bundle, `deploy.yml` inchangé) : bouton « Ouvrir dans VSCode » (onglet Scripts + menu Window + WebMCP) ouvrant un nouvel onglet avec tous les scripts du projet courant (solo ou room) importés en `Assets/Scripts/*.ts|*.cs` dans l'IndexedDB du clone (Monaco TypeScript/C#). Transport même origine sans scripts ni code de room dans l'URL : session `localStorage` (`unity-vrc-webxr:vscode-sessions`) référencée par id opaque `?session=`, retour par scan de l'arborescence du clone (700 ms + beforeunload) + `BroadcastChannel`/`storage`, réconciliation éditeur (modifié/créé/renommé avec classe renommée et id conservé/supprimé détaché, undo par rafale). Session dirty d'un autre contexte jamais appliquée au mauvais projet, appliquée au retour dans son contexte ; dernier écrivain gagne en édition simultanée. Hors standalone (espace Muse hébergé) : message explicatif, aucun lien mort. Monaco chargé depuis le CDN jsDelivr comme l'espace d'origine. Tests : `client/test-vscode-sync.ts`, `server/test-standalone.mjs` (`/vscode`, redirection session, README non servi). **Fenêtre sans frame** : le clone occupe toute la surface de l'onglet (aucune fausse bordure/cadre), barre de titre conservée avec les 3 boutons fonctionnels — ✕ `window.close()` (fermable car ouvert par le bouton ; repli message clair + Ctrl+W si onglet ouvert manuellement, scripts renvoyés avant fermeture), — réduction simulée dans une barre des tâches en bas de la page (une page ne peut pas se minimiser dans celle du système ; état/onglets/scripts conservés, restauration à l'identique par clic sur l'icône, état agrandi retrouvé), □ bascule quasi plein écran `requestFullscreen`/`exitFullscreen` (Échap navigateur) avec repli maximisation CSS pleine surface, icône carré ⇄ restaurer + `aria-pressed`, double-clic titre = même bascule, boutons visibles aussi sur mobile. Test : `client/test-vscode-window.ts` + clics réels navigateur headless contre le clone standalone.
- **Déclarations de types Udon#** (`vscode/udon.d.ts`, canonique versionné, servi sur `/vscode/udon.d.ts`, inclus au bundle ; copie embarquée identique `UDON_TYPES_LIB` dans `vscode/index.html`, ouverte dans Monaco comme vrai modèle lecture seule `types/udon.d.ts` — fichier virtuel visible dans l'explorateur, jamais IndexedDB/synchronisé/exporté ; extraLib seulement pour le worker JavaScript, le modèle suffit côté TypeScript ; `registerEditorOpener` + historique Alt+←/→ pour « Atteindre la définition » vers `udon.d.ts` ou un autre script ; classes de scripts du projet déclarées en ambiant généré `types/project-scripts.d.ts`, régénéré à l'édition, car le dialecte interdit les `import` et chaque `export class` est un module TS — sans cela un champ typé vers un autre script serait « Cannot find name », F12 redirige vers la vraie classe, membres via signature d'index `any`) : APIs Udon# / Unity 2022.3 / VRChat SDK Worlds du dialecte (UdonSharpBehaviour + événements, primitifs alias `number`/`boolean`, Debug, GameObject/Transform/Vector/Quaternion/Color, Time/Mathf/Random/Input/Physics, composants rendu/physique/audio/UI/TextMeshPro, Networking, VRCPlayerApi, VRCUrl, Data Containers + VRCJson, vidéo, persistance, `@UdonSynced`), noms vérifiés dans la doc VRChat Creator / UdonSharp, aucune API inventée (SceneManager/Resources/PlayerPrefs absents, non exposés à Udon). Options du dialecte seulement en workspace VRChat (session ou `Assets/Scripts/*.ts` présent) : `experimentalDecorators`, `strictPropertyInitialization` et `strictNullChecks` coupés (champs Inspector, références C# nullables) ; autres diagnostics inchangés. Jamais synchronisé comme script, jamais exporté dans le zip. Convertisseur aligné : `TYPE_MAP` couvre les mêmes types, `using` conditionnels par namespace nommé. Approximations documentées dans l'en-tête de `udon.d.ts` et `docs/utilisateur/scripts.md`. Tests : `client/test-udon-types.ts` (copie identique, zéro diagnostic sur le template et un script réseau, vraie erreur toujours diagnostiquée, conversion + using), `server/test-standalone.mjs` (`/vscode/udon.d.ts`).

- **Définitions de types C# / Udon# direct** (ADR-0018) : source unique `vscode/udon.d.ts` ; `scripts/generate-udon-types.mjs` (`bun run generate:udon-types`, `--check`) dérive `vscode/UdonSharp.cs` (stubs lisibles, namespaces réels, ~200 types/~1 600 membres, servi `/vscode/UdonSharp.cs`, fichier virtuel lecture seule `types/UdonSharp.cs` du clone, jamais synchronisé/exporté, jamais à ajouter à Unity), `client/src/udonCatalog.generated.ts` et les copies embarquées du clone (`UDON_CSHARP_LIB`/`UDON_CSHARP_CATALOG`). Écarts C#-only explicites : `out`/`ref` réels, surcharges entières, opérateurs, `System.String`, attributs Unity/System, `UdonSyncMode`. Clone : providers Monaco C# maison (complétion, hover, signature, F12 vers `types/UdonSharp.cs` à la ligne `stubLine` ou vers la vraie classe d'un autre script, diagnostics conservateurs source « Udon# »). Onglet Scripts : même aide via `udonAssist.ts` (complétion à la frappe/Ctrl+Espace, hover, barre de signature, squelettes d'événements), pour `.cs` comme `.ts`. Contrôle conservateur : script Udon# valide typique = zéro diagnostic, vraie erreur (attribut/type/membre inconnu sur receveur connu) signalée ; receveur inconnu = silence. Pas de compilateur C# navigateur. Tests : `client/test-udon-csharp.ts`, `server/test-standalone.mjs`.
- **Simulation Play + interaction paramétrable** (ADR-0019, spec 01 §4) : interpréteur honnête `playSim.ts` (TS + C# : champs, Start/Update, Random/Color/material.color, SetActive, transform, Debug.Log, SendCustomEvent… ; non simulable signalé en Console en français). Par objet (`InteractionSettings`, Inspector > Udon Behaviour) : méthode `click`/`proximity`/`key`/`hover`, fonction du script choisie (liste des méthodes sans paramètre, défaut automatique Interact), texte, distance max, touche — persistés, synchronisés en room, reportés au placeholder exporté (`interactionText`/`proximity` + consignes). WebMCP `set_interaction`/`interact_object`. Test : `client/test-play-sim.ts`.

## 5. Limites connues

- Convertisseur syntaxique, pas un compilateur TypeScript : pas d'inférence, pas de résolution de noms, expressions transmises telles quelles après conversions listées ; une erreur de type C# peut n'apparaître qu'à la compilation Unity.
- Héritage entre scripts utilisateur impossible (contrainte UdonSharp).
- La compilation Udon finale et les champs publics se valident dans Unity + SDK, pour les deux langages.
- Définitions C# : résolution de noms conservatrice seulement (pas d'inférence fine, pas de contrôle complet des surcharges) ; stubs générés jamais compilables dans Unity.
- Simulation Play : sous-ensemble interprété (réseau/vidéo/persistance/Input non simulés, signalés) ; position de proximité = position locale de l'objet.
