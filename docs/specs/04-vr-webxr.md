# Spec 04 — VR WebXR

Documents internes, inaccessibles depuis le web (voir [README](README.md)).

Implémentation : `client/src/Editor3D.ts` (session, rig, manettes, aide en casque), déclenchement et guidage dans `client/src/App.tsx` (`enterVR`, dialogue VR bloquée).

## 1. Session

- API WebXR `immersive-vr`, rendu Three.js XR. Entrée par bouton « Entrer en VR », menu Window, ou outil WebMCP `enter_vr` (consequential).
- Résultats typés `EnterVRResult = started | blocked | unsupported | refused` :
  - `blocked` : fenêtre intégrée sans permission `xr-spatial-tracking` (détection `permissionsPolicy.allowsFeature`) → dialogue de guidage français (ouvrir en pleine page dans le navigateur du casque), erreur brute conservée en Console ;
  - `unsupported` : pas de WebXR / pas de session immersive sur l'appareil ;
  - `refused` : demande de session rejetée par le navigateur.
- Rig placé au spawn du VRCWorld (`findSpawnObject` : enfant Spawn Point du VRCWorld/descriptor s'il existe, sinon le VRCWorld ; `[0,0,-2]` par défaut) ; aide des contrôles affichée en casque au démarrage ; à la sortie, caméra bureau restaurée, gizmo bureau réactivé.

```mermaid
stateDiagram-v2
    [*] --> Bureau
    Bureau --> Verification: Entrer en VR
    Verification --> DialogueBloque: iframe sans permission XR
    Verification --> Bureau: unsupported / refused<br/>(message Console)
    Verification --> SessionVR: started (rig au spawn,<br/>aide affichée)
    DialogueBloque --> Bureau: Compris, continuer en bureau
    SessionVR --> SessionVR: sélection / saisie / déplacement<br/>(sync Inspector, Undo, multi)
    SessionVR --> Bureau: sortie casque<br/>(caméra bureau restaurée)
```

## 2. Manettes Quest (mapping xr-standard vérifié)

Deux contrôleurs visibles (gauche cyan, droite orange), rayons de pointage + marqueur d'impact. Gamepad : gâchette bouton 0, grip 1, clic stick 3, A/X 4, B/Y 5, stick axes 2/3. Source unique de l'aide : `VR_CONTROL_LINES` (casque, Console, fenêtre d'aide bureau disent la même chose).

| Contrôle | Comportement |
| --- | --- |
| Gâchette | Raycast : sélectionner l'objet pointé ; vide = désélectionner ; sur le panneau d'aide = le masquer |
| Grip maintenu | Saisie : l'objet suit la main en conservant l'offset initial ; relâcher = commit (une étape Undo, diffusion multi) |
| Stick gauche | Déplacement dans le plan, direction relative au regard |
| Stick droit ←/→ | Snap turn 30° (hystérésis : armé < 0,35, déclenché > 0,65 avec dominance horizontale) |
| Stick droit ↑/↓ | Monter / descendre le rig |
| A / X | Dupliquer la sélection ; sinon créer un cube devant le rig |
| B / Y | Supprimer la sélection |
| Clic stick gauche | Undo |
| Clic stick droit | Afficher / masquer l'aide |

Événements de boutons en front montant (pas de répétition tant que maintenu, hors grip/sticks continus).

## 3. Intégration éditeur et multi

- Sélection VR = sélection éditeur (Hierarchy, Inspector, gizmo bureau synchronisés) ; saisie = mutation standard (Undo, persistance, diffusion room).
- Présence multi : position/orientation de la tête réelle du rig ; vocal P2P inchangé.
- Pas de gizmo TransformControls en VR (désactivé pendant la session) ; pas de Play simultané exigé : la VR est un mode d'édition, pas le Play bureau.

## 4. Limites connues

- Transformation fine (rotation/échelle précises, saisie numérique) en bureau uniquement.
- Pas de clavier virtuel : renommage, scripts, codes de room en bureau avant entrée.
- Validation réelle dépendante du casque : la logique est testée en simulation, les manettes physiques restent la référence (retours utilisateur).
- HTTPS requis (WebXR) ; pleine page requise hors iframe autorisée.
