# ADR-0014 — Clone VS Code exporté dans le repo, servi sur /vscode même origine, aller-retour des scripts par session localStorage

Statut : accepté. Specs associées : [05 — Scripts TypeScript / Udon#](../specs/05-scripts-ts-udon.md), [06 — WebMCP](../specs/06-webmcp.md), [07 — Standalone et bases](../specs/07-standalone-postgresql.md). S'appuie sur ADR-0003 (un serveur, un port) et ADR-0013 (contexte solo/room étanche).

## Contexte

Demande du propriétaire : exporter l'espace Muse existant « Clone de VS Code » (Monaco, fichiers IndexedDB) dans le repo, puis ajouter un bouton « Ouvrir dans VSCode » ouvrant le clone dans un nouvel onglet avec tous les scripts du projet, modifications revenues dans l'éditeur. L'éditeur de scripts intégré reçoit en parallèle une coloration syntaxique TypeScript/Udon# maison (`client/src/highlight.ts`), mais Monaco reste l'outil d'édition avancé (IntelliSense TypeScript, multi-fichiers).

Contraintes : les scripts (et le code de room, secret d'accès) ne doivent pas transiter en clair dans l'URL ; l'aller-retour doit être réel, pas une copie figée ; dans l'espace Muse hébergé, il n'y a pas de route même origine pour le clone ; le déploiement existant (bundle + `deploy.yml`) ne doit pas changer de forme.

## Décision

**Export source complète** : `vscode/index.html` est le fichier unique de l'espace « Clone de VS Code », copié tel quel, plus une section d'intégration délimitée (« Intégration éditeur de map VRChat ») et trois points d'accroche minimaux (pas de projet d'exemple en session, import au boot, hook de renommage). `vscode/README.md` documente provenance et limites ; il n'est pas servi sur le web.

**Service même origine** : le standalone sert `/vscode` → redirection 302 vers `/vscode/` (query conservée), puis `vscode/index.html` ; aucun autre fichier du dossier n'est exposé. Le bundle de déploiement embarque `vscode/index.html` (`scripts/bundle.mjs`) ; `deploy.yml` inchangé. `/health` expose `vscode: true/false`.

**Session partagée, id opaque dans l'URL** : le bouton (onglet Scripts, menu Window, outil WebMCP `open_vscode`) écrit une session dans le `localStorage` de la même origine et ouvre `/vscode/?session=<uuid>`. Le clone importe les scripts en `Assets/Scripts/*.ts|*.cs` dans son IndexedDB (remplace ce dossier, préserve le reste de son espace de travail, pas de seed d'exemple en session), puis renvoie tout changement de ce dossier (scan 700 ms + `beforeunload`/`visibilitychange`, contenu des modèles Monaco inclus) en réécrivant la session `dirty` et en prévenant l'éditeur par `BroadcastChannel` (événement `storage` en filet). L'éditeur réconcilie : modifié, créé, renommé (classe renommée, id et attachements conservés), supprimé (détaché, undo par rafale).

```mermaid
classDiagram
    class VsCodeSession {
        version: 1
        sessionId: string
        contextKey: string
        contextLabel: string
        projectName: string
        scripts: VsCodeScriptFile[]
        updatedBy: editor | vscode
        dirty: boolean
        updatedAt: number
    }
    class VsCodeScriptFile {
        id: string
        name: string
        language: typescript | udonsharp
        path: Assets/Scripts/Nom.ts|cs
        source: string
    }
    VsCodeSession "1" *-- "0..*" VsCodeScriptFile
    note for VsCodeSession "localStorage même origine\nunity-vrc-webxr:vscode-sessions\nURL : ?session=id opaque seulement"
```

**Étanchéité des contextes** (ADR-0013) : `contextKey` = `solo:<nom du projet>` ou `room:<code>` (le code ne vit que dans le localStorage, jamais dans l'URL). Une session `dirty` d'un autre contexte n'est jamais appliquée au projet courant ; elle est conservée (l'élagage ne jette jamais une session dirty) et appliquée au retour dans son contexte, y compris après fermeture de l'éditeur. Édition simultanée des deux côtés : dernier écrivain gagne. Un seul onglet clone par projet : les clones partagent l'arborescence IndexedDB `Assets/Scripts`.

**Repli hébergé honnête** : hors standalone (espace Muse), le bouton et l'outil WebMCP renvoient l'explication et n'ouvrent aucun lien mort ; l'onglet Scripts coloré reste l'éditeur. Monaco est chargé depuis le CDN jsDelivr, comme l'espace d'origine (internet requis pour la frappe dans le clone ; arborescence et synchronisation fonctionnent sans).

## Conséquences

- Protocole implémenté deux fois, à garder en miroir : `client/src/vscodeSync.ts` (éditeur, testé par `client/test-vscode-sync.ts`) et la section d'intégration de `vscode/index.html` (clone, JS vanilla). Toute évolution se répercute des deux côtés.
- Le clone reste un fichier unique de ~260 Ko dans le repo et le bundle ; ses évolutions futures se font dans l'espace d'origine puis réexport, ou directement dans `vscode/index.html` en préservant la section d'intégration.
- `server/test-standalone.mjs` couvre `/vscode` (200, redirection avec session, README 404, `/health`).
- WebMCP passe à 66 outils (`open_vscode`, consequential) ; ADR-0009 reste la décision de couverture, le compte y est historique.

## Alternatives envisagées

- **Scripts dans l'URL** (query/hash encodé) : rejeté — taille, historique du navigateur, code de room exposé, pas de retour propre.
- **postMessage avec poignée de main opener** : permettrait un transfert cross-origin depuis l'espace hébergé vers la production, mais le clone de production accepterait alors des injections de fichiers depuis n'importe quel site ouvrant un onglet ; rejeté au profit du même origine + repli explicatif.
- **API serveur de session** (actions + base) : rejeté — les scripts du projet solo invité et l'édition locale n'ont pas à transiter par le serveur ; le localStorage même origine suffit et fonctionne hors ligne de la base.
- **Monaco embarqué dans le bundle** : rejeté pour l'instant — l'espace d'origine charge Monaco depuis jsDelivr, l'export fidèle conserve ce comportement ; à reconsidérer si l'auto-hébergement hors ligne devient un besoin.
