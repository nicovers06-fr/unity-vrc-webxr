---
name: unity-vrc-webmcp
description: Ajouter ou étendre un outil WebMCP de l'éditeur (parité UI complète, annotations readOnly/consequential, erreurs françaises) ou vérifier la parité après une fonctionnalité manuelle. À utiliser dès qu'une action manuelle nouvelle apparaît dans l'interface.
---

# Outil WebMCP — parité UI complète

Lis `AGENTS.md`, `docs/specs/06-webmcp.md`, ADR-0009. Registre :
`client/src/App.tsx` (tableau `tools`, 71 outils), enregistrement
`client/src/webmcp.ts`, garde téléphone `client/src/phoneMode.ts`.

## Règles

1. **Parité** : tout ce qui se fait à la main se fait en WebMCP, dans le
   même changement que la fonction manuelle. L'outil appelle les **mêmes
   fonctions** que l'UI (undo/redo, diffusion multi, sauvegarde,
   validations identiques) — jamais une implémentation parallèle.
2. Description et erreurs en **français exploitable** ; résultat
   `toolOk({...})` / `toolError(message)`, jamais d'exception brute.
3. `inputSchema` strict : `additionalProperties:false`, énumérations
   **dérivées des catalogues** (kinds, composants, prefabs SDK, tags,
   layers), validation types/vecteurs/couleurs avec valeurs possibles
   dans le message d'erreur.
4. Annotations honnêtes : `readOnly` pour les lectures, `consequential`
   pour destructeur/externe (suppression, nouveau projet, room, micro,
   export, VR) — l'agent IA intégré demandera confirmation.
5. Référence d'objet : id ou nom exact, omis = sélection, ambigu = erreur
   listant les id candidats, introuvable = guider vers `list_objects`.
6. **Jamais exposés** : identifiants TURN, pseudo d'autrui, copie
   presse-papiers (renvoyer la valeur), conversation IA.
7. Téléphone spectateur : une édition nouvelle est refusée par
   `phoneWebMcpBlocked` par défaut ; n'ajoute à
   `PHONE_ALLOWED_WEBMCP_TOOLS` que du non-éditant (caméra, Play, room).
8. Contexte solo/room : aucun outil n'écrit dans l'autre contexte
   (ADR-0013) ; expose le contexte dans les lectures quand c'est utile.

## Vérification

```bash
bun run typecheck
node scripts/agent-sync.mjs && node scripts/agent-verify.mjs  # compteur 71
```

Mets à jour spec 06 (inventaire + compteur), doc utilisateur `webmcp.md`,
AGENTS.md/README si le total change. Teste l'outil réel dans un navigateur
WebMCP quand c'est possible ; sinon dis-le honnêtement.
