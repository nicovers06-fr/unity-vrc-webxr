# Clone de VS Code — intégré à l'éditeur de map

`index.html` est l'export complet, en source lisible, de l'espace Muse
**« Clone de VS Code »** (Monaco Editor, tous modules, fichiers dans
IndexedDB), tel que demandé : pas un binaire opaque, le fichier unique
d'origine, plus une section d'intégration clairement délimitée.

Le serveur auto-hébergé (`server/standalone.mjs`) le sert sur **`/vscode`**
(même origine que l'éditeur, même port), avec `udon.d.ts` sur
`/vscode/udon.d.ts` et les définitions C# `UdonSharp.cs` sur
`/vscode/UdonSharp.cs`. Le bundle de déploiement (`scripts/bundle.mjs`)
embarque `vscode/index.html`, `vscode/udon.d.ts` et `vscode/UdonSharp.cs` ;
ce README reste dans le repo et n'est pas servi sur le web.

## Bouton « Ouvrir dans VSCode »

Dans l'éditeur (onglet Scripts, menu Window, outil WebMCP `open_vscode`),
le bouton ouvre `/vscode/?session=<id opaque>` dans un nouvel onglet avec
**tous les scripts du projet courant** — projet solo ou projet de la room
selon le contexte — importés comme fichiers `Assets/Scripts/*.ts|*.cs`
dans l'arborescence du clone (Monaco : IntelliSense TypeScript et
C# / Udon# — complétion, hover, signature, F12, diagnostics).

Transfert sans URL en clair : ni les scripts ni le code de room ne passent
par l'URL. La session vit dans le `localStorage` de la même origine
(clé `unity-vrc-webxr:vscode-sessions`), référencée par l'id opaque.

## Fenêtre sans frame et boutons — □ ✕

Le clone s'affiche **sans frame** : pleine surface de l'onglet, sans
fausse bordure ni cadre de fenêtre autour. Titre de fenêtre
**« VSCode »**, logo VS Code en **icône de fenêtre** (favicon SVG).
Custom topbar inactive = **pas de boutons à droite** ; custom topbar
active = **logo VS Code à gauche de la topbar** (pas dans la barre de
menus en dessous), et en
overlay réel les boutons — □ ✕ sont ceux de l'OS. En aperçu de frame
custom, les 3 boutons simulés ont le comportement normal, dans les
limites d'une page web :

- **✕** ferme la fenêtre (`window.close()`) — possible quand l'onglet a
  été ouvert par le bouton « Ouvrir dans VSCode » ; si l'onglet a été
  ouvert manuellement, le navigateur refuse et le clone affiche un
  message clair (fermer l'onglet manuellement, Ctrl+W) au lieu d'un
  bouton mort. Les scripts sont renvoyés à l'éditeur avant fermeture.
- **—** (trait horizontal) réduit le clone dans une **barre des tâches
  affichée en bas de la page** : une page web ne peut pas se minimiser
  dans la barre des tâches du système, la minimisation est donc simulée
  proprement dans la page. État, onglets et scripts sont conservés ;
  cliquer l'icône du clone dans la barre des tâches le restaure à
  l'identique (un état agrandi est retrouvé).
- **□** bascule agrandi (quasi plein écran) / restauré :
  `requestFullscreen`/`exitFullscreen` quand le navigateur l'autorise
  (Échap en sort, géré par le navigateur), sinon maximisation CSS
  pleine surface avec message. L'icône reflète l'état (carré ⇄
  restaurer) ; double-clic sur la barre de titre = même bascule.

Test : `client/test-vscode-window.ts` (statique) + clics réels des 3
boutons vérifiés dans un navigateur contre le clone standalone.

## Déclarations de types Udon# (`udon.d.ts`)

`udon.d.ts` (à côté de ce README) contient les déclarations de types
TypeScript complètes des APIs Udon# / Unity / VRChat du dialecte
TypeScript → UdonSharp : `UdonSharpBehaviour` et ses événements, types
primitifs (`int`, `float`, `bool`…), `Debug`, `GameObject`, `Transform`,
`Vector3`, `Color`, `Time`, `Mathf`, `Physics`, composants UI/TextMeshPro,
`Networking`, `VRCPlayerApi`, `VRCUrl`, Data Containers, `@UdonSynced`…

Le clone en embarque une copie identique (`UDON_TYPES_LIB` dans
`index.html`, vérifiée par `client/test-udon-types.ts`) ouverte dans
Monaco comme vrai fichier du workspace en lecture seule
(`types/udon.d.ts`, visible dans l'explorateur, jamais écrit dans
IndexedDB) : aucun soulignement rouge sur les identifiants légitimes,
autocomplétion et survol inclus, et « Atteindre la définition »
(F12, Ctrl+clic — ou vers un autre script du projet) ouvre l'onglet à
la déclaration visée, avec retour Alt+← / Avancer Alt+→ (menu Aller).
Monaco standalone n'ayant pas de service d'ouverture de fichier, le
clone enregistre un `registerEditorOpener` qui ouvre l'onglet cible.
Les classes des scripts du projet (`Assets/Scripts/*.ts`) sont en plus
déclarées en ambiant généré (`types/project-scripts.d.ts`, régénéré à
l'édition) : le dialecte interdit les `import`, donc un champ typé
vers un autre script (`public helper: Helper;`) ne doit être ni
souligné en rouge ni sans définition — F12 redirige vers la vraie
classe dans son fichier (membres via signature d'index `any`, type
non vérifié finement). En session éditeur de map
(ou dès qu'un `Assets/Scripts/*.ts` existe), les options du dialecte
s'appliquent aussi (décorateurs, champs Inspector sans initialiseur,
références nullables) ; les autres diagnostics restent actifs, une vraie
erreur est toujours soulignée. Le serveur standalone sert aussi le
fichier canonique sur `/vscode/udon.d.ts` (utilisable dans un vrai
VS Code). Ce n'est pas un script du projet : jamais synchronisé vers
l'éditeur, jamais exporté dans le zip VRChat. Approximations du typage
(alias `number`, opérateurs C# non typables, paramètres `out`…) :
voir l'en-tête de `udon.d.ts` et `docs/utilisateur/scripts.md`.

## Définitions de types C# / Udon# direct (`UdonSharp.cs`)

Le pendant C# de `udon.d.ts`, **généré depuis la même source** par
`scripts/generate-udon-types.mjs` (`bun run generate:udon-types`,
`--check` pour vérifier) : `UdonSharp.cs` (stubs lisibles, namespaces
réels, ~200 types / ~1 600 membres, signatures C# réelles avec
`out`/`ref`, surcharges entières et opérateurs) et le catalogue
structuré consommé par les providers Monaco C# maison du clone
(copies embarquées `UDON_CSHARP_LIB` / `UDON_CSHARP_CATALOG` dans
`index.html`, régénérées, jamais éditées à la main). Ouvert dans le
clone comme fichier virtuel lecture seule `types/UdonSharp.cs` :
complétion, hover, aide de signature, F12/Ctrl+clic vers la
déclaration (ligne exacte du catalogue) ou vers la vraie classe d'un
autre script, soulignement conservateur des noms inconnus (script
Udon# valide typique = aucun soulignement). Jamais synchronisé comme
script, jamais exporté dans le zip, jamais à ajouter à un projet
Unity. Pas de compilateur C# dans le navigateur : résolution de noms
conservatrice, compilation Udon finale dans Unity. Tests :
`client/test-udon-csharp.ts`, `server/test-standalone.mjs`
(`GET /vscode/UdonSharp.cs`).

## Aller-retour des modifications

Le clone surveille `Assets/Scripts/*.ts|*.cs` (fichiers directs du
dossier, noms en lettres/chiffres/`_`) et renvoie tout changement à
l'éditeur via la session partagée + `BroadcastChannel` :

- édition de la source (même non enregistrée dans le clone) ;
- création d'un fichier → nouveau script dans le projet ;
- renommage → script renommé, classe renommée dans la source,
  attachements aux objets conservés (l'id suit le fichier) ;
- suppression → script retiré et détaché (annulable par Ctrl+Z).

Si l'éditeur est fermé ou dans un autre contexte (autre room, projet
solo) pendant l'édition dans le clone, la session reste « dirty » et est
appliquée au retour dans le bon contexte : rien n'est perdu en silence.
Si le même script est édité des deux côtés en même temps, le dernier
écrivain gagne. Un seul onglet clone par projet à la fois : deux clones
ouverts sur des projets différents partagent la même arborescence
IndexedDB `Assets/Scripts`.

Sans paramètre `session`, `/vscode` se comporte comme le clone d'origine
(espace de travail IndexedDB propre, projet d'exemple au premier
lancement). En session, le projet d'exemple n'est pas créé et le contenu
de `Assets/Scripts/*.ts|*.cs` est remplacé par les scripts du projet ;
le reste de l'espace de travail du clone est préservé.

## Limites honnêtes

- **Espace Muse hébergé** : pas de route `/vscode` même origine, le
  bouton affiche un message clair au lieu d'ouvrir un lien mort. La
  fonction est disponible sur le serveur auto-hébergé (production
  unity-multi-vrc.nicovers06.fr ou ton instance).
- **Monaco est chargé depuis le CDN jsDelivr**, comme dans l'espace
  d'origine : il faut un accès internet pour l'éditeur du clone.
  L'arborescence et la synchronisation fonctionnent sans Monaco, mais
  pas la frappe.
- Le protocole de session est implémenté des deux côtés :
  `client/src/vscodeSync.ts` (éditeur) et la section « Intégration
  éditeur de map VRChat » de `vscode/index.html` (clone). Toute
  évolution se répercute des deux côtés ; tests :
  `client/test-vscode-sync.ts` et `server/test-standalone.mjs`.
- Les déclarations Udon# vivent en copies identiques/générées :
  `vscode/udon.d.ts` (canonique, source unique, servi sur
  `/vscode/udon.d.ts`) + `UDON_TYPES_LIB` embarqué, et
  `vscode/UdonSharp.cs` (généré, servi sur `/vscode/UdonSharp.cs`) +
  `UDON_CSHARP_LIB`/`UDON_CSHARP_CATALOG` embarqués (le clone est un
  fichier unique). Toute évolution passe par `udon.d.ts` puis
  `bun run generate:udon-types` ; tests : `client/test-udon-types.ts`,
  `client/test-udon-csharp.ts`.
