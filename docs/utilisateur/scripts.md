# Scripts TypeScript et Udon#

Ta map peut avoir de la logique : boutons qui changent de couleur, portes, compteurs, zones qui réagissent aux joueurs… Dans VRChat, cette logique s'écrit en **UdonSharp (Udon#)**, le C# restreint du SDK Worlds. Ici, tu as deux façons d'écrire tes scripts, dans le même onglet **Scripts** (panneau du bas, ou Help > Scripts TypeScript / Udon#) :

- **TypeScript `.ts`** : converti automatiquement en Udon# `.cs` à l'export VRChat.
- **Udon# direct `.cs`** : écrit en C# UdonSharp, exporté **tel quel**, sans conversion.

Les scripts vivent dans la scène : ils sont sauvegardés avec le projet, annulables par Undo, et synchronisés aux autres joueurs en multi, comme les objets.

## Créer et attacher un script, pas à pas

1. Ouvre l'onglet **Scripts** en bas de l'éditeur.
2. Clique sur **+ TypeScript** ou **+ Udon#** : un script est créé depuis un template `Interact` fonctionnel (compteur d'interactions, objet activé/désactivé en alternance).
3. Renomme-le dans le champ en haut de l'éditeur de script (le nom de la classe dans la source suit automatiquement). Le nom ne garde que lettres, chiffres et `_` ; un nom commençant par un chiffre est préfixé `Script`.
4. Écris ton code dans la zone d'édition : **coloration syntaxique** adaptée au langage du script (`.ts` ou `.cs` — mots-clés, types Unity/VRChat, méthodes, chaînes, nombres, commentaires, `@UdonSynced` / `[UdonSynced]` en orange), numéros de ligne à gauche (en rouge sur les lignes en erreur), ligne courante surlignée. Tabulation insère deux espaces ou indente les lignes sélectionnées, Maj+Tabulation désindente, et Entrée conserve l'indentation (avec un niveau de plus après `{`). L'aperçu **Voir le C# généré** est coloré lui aussi, en grammaire Udon#.
5. **Attache le script à un objet** : menu « Attacher à » en haut du panneau, ou depuis l'Inspector de l'objet (section Udon Behaviour). L'attachement active automatiquement le composant Udon Behaviour de l'objet. Un même script peut être attaché à plusieurs objets ; **Détacher** le retire partout.
6. Vérifie les erreurs : elles s'affichent en français, avec le numéro de ligne, au-dessus du code, et aussi dans les validations de l'onglet VRChat SDK. Le bouton **Voir le C# généré** (TypeScript) montre exactement le `.cs` qui partira dans le zip ; pour l'Udon# direct, le bouton **Validation** montre le résultat des contrôles.
7. À l'export, chaque script valide devient `Assets/Scripts/<Nom>.cs` (+ son `.meta`), et l'Udon Behaviour des objets attachés référence ce programme.

> Un script en erreur n'est **jamais** exporté en C# faux : le zip contient alors sa source (`.source.txt`) et un rapport `ERREURS.txt` expliquant quoi corriger. Corrige dans l'éditeur, puis réexporte.

## Ouvrir dans VSCode (Monaco)

Le bouton **Ouvrir dans VSCode** (onglet Scripts, ou menu Window) ouvre le **clone de VS Code** de l'éditeur — Monaco, le moteur de VS Code — dans un nouvel onglet, avec **tous les scripts du projet courant** (projet solo ou projet de la room, selon le contexte) dans le dossier `Assets/Scripts/` de son arborescence : coloration et IntelliSense TypeScript, coloration C# pour l'Udon#.

L'aller-retour est automatique : toute modification dans `Assets/Scripts/` du clone revient dans l'éditeur — édition de la source (même sans enregistrer dans le clone), création d'un fichier (nouveau script), renommage (script et classe renommés, attachements aux objets conservés), suppression (script retiré et détaché, annulable par Ctrl+Z). Si l'éditeur est fermé ou dans un autre contexte pendant que tu édites dans le clone, les modifications sont conservées et appliquées au retour dans le bon contexte : rien n'est perdu, et un script n'est jamais appliqué au mauvais projet. Si tu édites le même script des deux côtés en même temps, le dernier écrivain gagne ; garde un seul onglet clone par projet.

Deux conditions, dites honnêtement :

- Le clone est servi sur `/vscode` par le **serveur auto-hébergé** (production ou ton instance), même origine que l'éditeur. Dans l'espace Muse hébergé, cette route n'existe pas : le bouton affiche l'explication au lieu d'ouvrir un lien mort, et l'onglet Scripts reste ton éditeur (avec coloration syntaxique).
- Monaco est chargé depuis le CDN jsDelivr, comme dans l'espace « Clone de VS Code » d'origine : il faut un accès internet pour l'éditeur du clone.

Les noms de fichiers dans le clone suivent la règle des scripts (lettres, chiffres, `_`) et seuls les fichiers directs de `Assets/Scripts/` en `.ts` / `.cs` sont synchronisés. Même principe pour les **shaders custom** : les fichiers directs de `Assets/Shaders/` en `.shader` sont synchronisés vers le projet (création par **Fichier > Nouveau shader custom…**, voir [Shaders](shaders.md)), et le clone embarque un **panneau assistant IA** (Ctrl+Alt+I, modes Ask/Agent/Plan, voir [Agent IA](ia.md)).

### Frame custom du clone (app installée)

Ouvert depuis l'application installée avec la frame système cachée
(chevron ▾ > « Masquer la barre de titre »), le clone affiche sa **barre
de titre maison** au-dessus des menus, comme l'app principale : **clique
et maintiens sur la topbar pour déplacer la fenêtre**, les boutons
système — □ ✕ restent ceux de ton OS, et le **logo VS Code est à
gauche de la topbar** (pas dans la barre de menus en dessous) ; c'est
aussi l'**icône de la fenêtre**, dont le
titre est **« VSCode »**. Dès que tu réactives la frame système, la
custom topbar **disparaît** (les menus restent) et les boutons simulés
à droite aussi. En onglet navigateur, pas de custom topbar ;
**Affichage > Aperçu de la frame custom** la montre à titre d'exemple
(avec les boutons — □ ✕ simulés).

### Fenêtre sans frame : les boutons — □ ✕

Le clone s'ouvre **sans frame** : il occupe toute la surface de l'onglet, sans fausse bordure de fenêtre autour. Tant que la custom topbar n'est pas active, **aucun bouton à droite** ; en aperçu de frame custom, les 3 boutons habituels sont fonctionnels :

- **✕** ferme la fenêtre (tes modifications sont renvoyées à l'éditeur avant). Si tu as ouvert l'onglet du clone manuellement plutôt que par le bouton **Ouvrir dans VSCode**, le navigateur interdit à la page de se fermer : un message te le dit, ferme alors l'onglet toi-même (Ctrl+W).
- **—** réduit le clone dans une **barre des tâches en bas de la page** — une page web ne peut pas se minimiser dans la barre des tâches de Windows/macOS, c'est donc simulé dans la page. Tes onglets et scripts restent intacts : clique l'icône du clone dans cette barre pour le restaurer à l'identique.
- **□** agrandit en quasi plein écran, et recliquer restaure (l'icône devient « restaurer » quand c'est agrandi ; Échap sort aussi du plein écran). Si le navigateur refuse le vrai plein écran, la fenêtre occupe toute la surface de l'onglet. Double-clic sur la barre de titre = même bascule.

### Déclarations de types Udon# intégrées, TypeScript et C# (plus de soulignements rouges)

Le clone embarque les **déclarations de types TypeScript des APIs Udon# / Unity / VRChat** (`vscode/udon.d.ts` dans le repo, copie ouverte dans Monaco comme fichier lecture seule `types/udon.d.ts`, aussi servie sur `/vscode/udon.d.ts` pour un vrai VS Code). Les identifiants du dialecte sont donc connus de l'éditeur : `UdonSharpBehaviour` et ses événements (`Interact`, `OnPlayerJoined`, `OnDeserialization`…), types primitifs (`int`, `float`, `bool`…), `Debug.Log/LogWarning/LogError`, `GameObject`, `Transform`, `Vector2/3/4`, `Quaternion`, `Color`, `Time`, `Mathf`, `Random`, `Input`, `Physics`, `RaycastHit`, `Collider`, `Rigidbody`, `Renderer`, `Material`, `AudioSource`, `Animator`, composants UI et TextMeshPro, `Networking`, `VRCPlayerApi`, `VRCUrl`, `DataToken/DataList/DataDictionary`, `VRCJson`, `SendCustomEvent`, `SendCustomEventDelayedSeconds`, `RequestSerialization`, décorateur `@UdonSynced`… L'autocomplétion et le survol Monaco en profitent aussi.

En session éditeur de map (ou dès qu'un `Assets/Scripts/*.ts` existe), le clone applique en plus les options du dialecte : décorateurs expérimentaux (`@UdonSynced`), champs publics sans initialiseur acceptés (ils sont réglés dans l'Inspector Unity, ex. `public target: GameObject;`), références nullables comme en C#. **Les autres diagnostics restent actifs** : un identifiant inconnu, un mauvais type de champ ou d'argument sont toujours soulignés en rouge — c'est une vraie erreur à corriger.

Ce fichier de déclarations n'est **pas** un script du projet : il n'est ni synchronisé vers l'éditeur, ni exporté dans le zip VRChat. Dans le clone, il apparaît en lecture seule sous `types/udon.d.ts` : **« Atteindre la définition »** (F12 ou Ctrl+clic sur `UdonSharpBehaviour`, `Debug`, `Vector3`… ou sur un symbole d'un autre script du projet) ouvre l'onglet à la déclaration, et **Alt+←** revient en arrière (Alt+→ pour avancer, menu **Aller**).

**Le même catalogue existe pour le C# / Udon# direct.** Les définitions C# sont générées depuis la même source (`vscode/UdonSharp.cs`, stubs lisibles avec les vrais namespaces, servis sur `/vscode/UdonSharp.cs`, fichier lecture seule `types/UdonSharp.cs` dans le clone — jamais synchronisé, jamais exporté, et à ne jamais ajouter à un projet Unity : il redéclare les types réels du SDK). Pour un fichier `.cs`, le clone offre donc aussi :

- **complétion** après le point (`Debug.` → `Log`, `LogWarning`…), dans les attributs (`[Udon…]` → `UdonSynced`, `UdonBehaviourSyncMode`…), après `new`, dans les `using`, et squelettes d'événements (`Interact`, `OnPlayerJoined`…) au niveau de la classe ;
- **survol** avec signature et documentation, **aide de signature** pendant un appel (paramètre actif surligné) ;
- **F12 / Ctrl+clic** vers la déclaration dans `types/UdonSharp.cs` (ou vers la vraie classe d'un autre script du projet) ;
- **soulignement des vraies erreurs** : attribut, type ou membre inconnu (`Debug.Logg`, `[UdonSyncd]`…) — un script Udon# valide typique n'a aucun soulignement.

Les signatures C# sont les vraies : paramètres `out`/`ref` (`Physics.Raycast(..., out RaycastHit hit)`, `TryGetValue(..., out DataToken token)`), surcharges entières (`Random.Range(int, int)`), opérateurs (`Vector3 + Vector3`), attributs (`[UdonSynced(UdonSyncMode.Smooth)]`, `[FieldChangeCallback(nameof(X))]`).

**L'onglet Scripts intégré offre la même aide**, pour `.cs` comme `.ts` : complétion à la frappe (point, `[`, `@`) et **Ctrl+Espace**, navigation aux flèches, acceptation Tab/Entrée, survol différé avec signature, barre de signature pendant un appel. Limite honnête, dans les deux éditeurs : il n'y a **pas de compilateur C# dans le navigateur** — c'est une résolution de noms conservatrice (ce qui est inconnu sur un type connu est signalé, le reste est laissé tranquille), et la compilation Udon finale se valide dans Unity.

Approximations du typage, dites honnêtement :

- `int` / `float` / `double` sont des alias de `number` (TypeScript ne distingue pas les nombres C#) : pas de division entière, pas de suffixe `1.5f`.
- Les opérateurs C# surchargés (`Vector3 + Vector3`, `Quaternion * Vector3`) ne sont pas typables en TypeScript : écris `new Vector3(a.x + b.x, a.y + b.y, a.z + b.z)`, ou passe par `Transform.Translate` / `Vector3.Lerp`.
- Les paramètres C# `out` (`Physics.Raycast`, `VRCJson.TryDeserializeFromJson`) sont déclarés en paramètre ordinaire : passe un objet, il reçoit le résultat.
- `GetComponent<T>()` est reconnu par Monaco mais refusé par le convertisseur (génériques non supportés) : préfère un champ typé réglé dans l'Inspector.

## TypeScript : le sous-ensemble converti

Le convertisseur couvre un sous-ensemble honnête et documenté. La forme attendue :

```typescript
export class MonBouton extends UdonSharpBehaviour {
  public clickCount: int = 0;
  public target: GameObject;
  public highlightColor: Color;

  Start(): void {
    Debug.Log("MonBouton prêt");
  }

  Interact(): void {
    this.clickCount = this.clickCount + 1;
    if (this.target != null) {
      this.target.SetActive(this.clickCount % 2 == 0);
    }
    Debug.Log("Interactions : " + this.clickCount);
  }
}
```

### Ce qui est supporté

- **Une classe exportée** par fichier, héritant de `UdonSharpBehaviour`. Les `using` UdonSharp / UnityEngine / VRC.SDKBase / VRC.Udon sont générés automatiquement.
- **Champs typés** : `public nom: Type = valeur;` (aussi `private`, `protected`, `readonly`). Un champ public devient un champ réglable dans l'Inspector Unity. Préfixe un champ de `// @UdonSynced` (ou `@UdonSynced`) pour générer l'attribut `[UdonSynced]` de synchronisation réseau.
- **Types** : `number`/`float`, `int`, `double`, `string`, `boolean`/`bool`, `void`, les autres primitifs C# (`byte`, `uint`, `long`, `char`…), `Vector2/3/4`, `Quaternion`, `Color`/`Color32`, `Rect`, `Bounds`, `Ray`/`RaycastHit`, `GameObject`, `Transform`/`RectTransform`, composants Unity (`AudioSource`, `Renderer`, `MeshRenderer`, `Material`, `Collider` et ses formes, `Rigidbody`, `Light`, `Camera`, `Animator`, `ParticleSystem`…), composants UI et TextMeshPro (`Canvas`, `Button`, `Toggle`, `Slider`, `TextMeshProUGUI`…), types VRChat (`VRCPlayerApi`, `VRCUrl`, `UdonBehaviour`, `VRCPickup`, `VRCStation`, `VRCObjectPool`, lecteurs vidéo…), Data Containers (`DataToken`, `DataList`, `DataDictionary`), enums courants (`KeyCode`, `NetworkEventTarget`, `TokenType`…), `object`, et les tableaux `Type[]`. Les `using` des namespaces utilisés (`VRC.SDK3.Data`, `VRC.SDK3.Components`, `UnityEngine.UI`, `TMPro`…) sont générés automatiquement, seulement quand le script les nomme. Ce sont les mêmes types que les déclarations intégrées au clone VS Code (voir ci-dessus).
- **Méthodes** : `Start`, `Update`, tes méthodes propres, et les événements VRChat reconnus, convertis en `public override` automatiquement : `Interact`, `OnPlayerJoined`, `OnPlayerLeft`, `OnPlayerTriggerEnter/Exit/Stay`, `OnPlayerCollisionEnter/Exit/Stay`, `OnPlayerRespawn`, `OnPickup`, `OnDrop`, `OnPickupUseDown/Up`, `OnOwnershipTransferred`, `OnOwnershipRequest`, `OnDeserialization`, `OnPreSerialization`, `OnPostSerialization`, `OnMasterTransferred`, `OnVideoReady/Start/Play/Pause/End/Loop/Error`, `OnStationEntered/Exited`, `OnAvatarChanged`, `OnImageLoadSuccess/Error`, `OnStringLoadSuccess/Error`, `OnPlayerDataUpdated`, `OnContactEnter/Exit`, `InputJump/Use/Grab/Drop/Move…/Look…`, `PostLateUpdate`.
- **Paramètres typés** obligatoires : `MaMethode(compteur: int, nom: string): void`.
- **Corps de méthode** : `if/else`, `for` classique, `for (const x of liste)` (converti en `foreach`), `while`, opérateurs habituels, déclarations locales typées (`const vitesse: float = 2.5;`) ou `var` implicites, appels Unity/VRChat courants (`Debug.Log`, `transform.position`, `gameObject.SetActive`, `Networking.LocalPlayer`…).
- **Conversions automatiques** : `===` → `==`, `!==` → `!=`, `console.log` → `Debug.Log`, `Math.` → `Mathf.`, template literals (texte entre backticks avec `${…}`) → chaînes interpolées C# `$"…"`.

### Ce qui est refusé, avec un message clair

Chaque construction hors sous-ensemble produit une erreur française avec le numéro de ligne — jamais une conversion silencieusement fausse :

- `import` (les using sont générés), autre chose qu'une classe au niveau du fichier, héritage d'une autre classe que `UdonSharpBehaviour` ;
- `async`/`await`, fonctions fléchées `=>`, fonctions libres, `interface`/`type`/`enum` ;
- méthodes de tableau `map/filter/forEach/reduce/find/some/every` (utilise une boucle `for`), spread `...`, `new Promise/Map/Set` ;
- `console.warn/error/info/debug` (utilise `Debug.LogWarning` / `Debug.LogError`), génériques `<T>()`, `typeof`, `instanceof`, optional chaining `?.` (teste `!= null` explicitement) ;
- paramètre sans type, type inconnu, membre de classe illisible, accolades déséquilibrées, contenu après la fin de la classe.

Si ton besoin tombe dans ces cas, écris le script en **Udon# direct** : c'est fait pour ça.

## Udon# direct : validation de base

Le `.cs` est exporté tel quel. L'éditeur ne compile pas le C# dans le navigateur ; il fait des contrôles structurels honnêtes :

- une classe déclarée, héritant de `UdonSharpBehaviour` (sinon erreur) ;
- `using UdonSharp;` et `using UnityEngine;` présents (sinon avertissement) ;
- accolades équilibrées (sinon erreur) ;
- classe et fichier du même nom (sinon avertissement : le zip contiendra `<Classe>.cs`, comme l'exige Unity) ;
- noms inconnus du catalogue de définitions C# (attribut, type, membre) en **avertissements non bloquants** : ils n'empêchent jamais l'export, Unity reste juge final.

Le template fourni montre la forme attendue, avec `public override void Interact()`.

## Tester en Play : interaction paramétrable

Appuie sur **Play** : les scripts attachés tournent en simulation (sous-ensemble honnête, TypeScript et Udon# direct : champs, `Start`/`Update`, `Random.Range`, `Color`, `material.color`, `Debug.Log` en Console, `SetActive`, `transform`…). Vise un objet interactif : son **texte d'interaction** s'affiche (réticule + libellé, comme VRChat) ; **clique dessus** pour déclencher — le CubeInteractif du projet de base change de couleur à chaque clic. En VR, c'est la gâchette. **Stop restaure la scène** d'avant Play (couleur d'origine comprise), comme Unity.

Rien n'est codé en dur : dans l'**Inspector > Udon Behaviour > Interaction**, chaque objet règle :

- la **méthode** : clic/gâchette (façon Interact VRChat), **proximité** (déclenche quand tu entres dans le rayon, réarmée à la sortie), **touche clavier** configurable (vise l'objet puis appuie sur la touche), ou **regard** (déclenche dès que tu vises l'objet) ;
- la **fonction appelée**, choisie dans la liste des méthodes sans paramètre de ton script (par défaut automatique : `Interact()` si elle existe) ;
- le **texte d'interaction** affiché (vide = `InteractionText` du script), la **distance max** en mètres, et la **touche** si méthode clavier.

Ces réglages sont sauvegardés dans le projet, synchronisés en room, et reportés dans le placeholder exporté (`interactionText` = Interaction Text du SDK, `proximity` = Proximity, avec la marche à suivre Unity pour les méthodes sans équivalent direct). Ce qui n'est pas simulable en Play (réseau, vidéo, persistance, `Input`…) est **signalé en Console en français**, jamais simulé en silence : le comportement réel se vérifie dans VRChat/Unity.

## Quand choisir quel langage ?

- **TypeScript** : écrire vite, avec les types de l'éditeur et des erreurs guidées en français. Idéal pour les interactions courantes.
- **Udon# direct** : tout ce que le sous-ensemble ne couvre pas — API SDK avancées, attributs fins, code copié d'un tutoriel UdonSharp existant.

Dans les deux cas, la **compilation Udon finale est validée dans Unity** avec le SDK Worlds : l'éditeur convertit et valide la structure, Unity compile le programme Udon. Si Unity signale une erreur dans un `.cs` généré depuis TypeScript, corrige le `.ts` ici puis réexporte — n'édite pas le `.cs` généré à la main, il serait écrasé à la prochaine exportation.

## Scripts et validations

L'onglet **VRChat SDK** intègre les erreurs de scripts dans ses validations, préfixées du nom du fichier et de la ligne. Il signale aussi :

- un objet dont le script attaché a été supprimé (erreur : détache ou rattache) ;
- un Udon Behaviour sans script attaché (avertissement : placeholder exporté).

Supprimer un script le détache automatiquement des objets qui l'utilisaient, et reste annulable par Ctrl+Z.
