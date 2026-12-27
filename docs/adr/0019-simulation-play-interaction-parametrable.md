# ADR-0019 — Simulation Play des scripts et interaction paramétrable par objet

Statut : Accepté (2026-12-27).

## Contexte

Le mode Play incarnait l'avatar (physique simplifiée) mais ne simulait pas les scripts : le CubeInteractif du projet de base importé, avec son `InteractExample.cs` attaché, ne réagissait à rien — impossible de tester une interaction sans passer par Unity/VRChat. Précision du propriétaire : « la méthode d'interaction et la fonction appelée doivent être paramétrables, pas en dur ».

## Décision

**Interpréteur honnête d'un sous-ensemble documenté** (`client/src/playSim.ts`), pour les scripts TypeScript comme Udon# direct : champs/propriétés simples, `Awake`/`OnEnable`/`Start`/`Update`, if/else, boucles, opérateurs, chaînes interpolées, `Random.Range`, `Color`, `Vector3`/`Quaternion` de base, `Mathf`, `Debug.Log` (Console), `GetComponent<Renderer>().material.color`, `gameObject.SetActive`, `transform.position/eulerAngles/localScale`, `GameObject.Find`, `Networking.LocalPlayer` (nom + position), `SendCustomEvent` et différés, `DataList`/`DataDictionary` de base. Tout le reste (réseau, vidéo, persistance, Input, Instantiate…) est signalé en Console en français, une fois par construction, jamais simulé en silence. Ce n'est ni un compilateur C# ni Udon : la validation finale reste Unity.

**Interaction paramétrable par objet** (`InteractionSettings` sur `GameObjectData`, réglée dans Inspector > Udon Behaviour > Interaction, parité WebMCP `set_interaction` / `interact_object`) :

- **Méthode** : `click` (clic gauche bureau / gâchette VR, façon Interact VRChat), `proximity` (entrée dans le rayon, réarmée à la sortie), `key` (touche clavier configurable en visant l'objet), `hover` (regard/survol, réarmé quand le regard se détourne).
- **Fonction appelée** : choix parmi les méthodes sans paramètre du script attaché (liste déroulante alimentée par l'analyse du script TS/C#) ; vide = automatique (`Interact()` si présente, sinon première méthode publique hors cycle de vie) ; jamais imposée, fonction introuvable = objet non interactif + avertissement.
- **Texte d'interaction** (vide = `InteractionText` du script, sinon libellé par défaut), **distance max** en mètres, **touche** (méthode clavier).

En Play, viser un objet interactif affiche son texte (réticule + libellé façon VRChat, toast en VR) ; l'aide visible rappelle « Clique sur un objet interactif ». Les mutations des scripts vivent dans la scène locale de travail, jamais diffusées ni sauvegardées : **Stop restaure le snapshot d'avant Play** (couleur d'origine comprise), comme Unity.

Les réglages persistent dans le projet (JSON de scène, anciens projets normalisés aux défauts), se synchronisent en room (op `upsertObject` : objet entier), et sont reportés dans le placeholder `UdonBehaviour` exporté : `interactionText` (= Interaction Text du SDK), `proximity` (= Proximity), méthode/fonction/touche en commentaires avec la marche à suivre Unity quand l'équivalent SDK n'existe pas tel quel (proximité → trigger + `OnPlayerTriggerEnter`, touche → `Input.GetKeyDown` dans `Update`, regard → raycast joueur).

## Conséquences

- WebMCP passe à 69 outils (`set_interaction`, `interact_object` ; `get_editor_state` expose `playInteractables`/`playHover`, `get_object` expose script + méthodes + interaction).
- Tests : `client/test-play-sim.ts` (cube C# change de couleur à chaque clic, équivalent TS, templates, fonction choisie, proximité/regard/touche, non-simulable signalé, restauration, persistance round-trip, export placeholder).
- La position monde utilisée pour la proximité est la position locale de l'objet (parents non composés) : approximation documentée, cohérente avec la physique Play simplifiée.

## Alternatives envisagées

- Transpiler les scripts en JavaScript et les `eval` : surface d'exécution arbitraire et sémantique C# fausse en silence, rejeté au profit d'un interpréteur borné (garde-fous boucle/récursion) qui dit ce qu'il ne sait pas faire.
- Méthode/fonction codées en dur (clic → `Interact()`) : explicitement refusé par le propriétaire.
- Synchroniser les mutations Play en room : contraire au modèle Unity (Play local, restauration à l'arrêt) et à l'isolation solo/room, rejeté.
