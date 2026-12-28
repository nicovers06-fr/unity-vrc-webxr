# ADR — décisions d'architecture (documents internes)

> **Inaccessible depuis le web.** Ces ADR vivent dans le repo uniquement : pas dans le bundle de déploiement, servis sous aucune route (`/docs/adr`, `/adr`, traversées… = 404, testé), aucun lien depuis l'application ni la documentation publique (`/docs`, sources dans `docs/utilisateur/`). Les spécifications fonctionnelles associées sont dans `docs/specs/`.

Format : contexte, décision, structure de données (diagrammes Mermaid `erDiagram`/`classDiagram` fidèles au code quand la décision porte sur des données : ADR-0001 modèle de scène, 0002 tables et migrations, 0004 messages de signalisation, 0005 messages DataChannel, 0010 scripts, 0011 composants VRC), conséquences, alternatives envisagées. Un ADR accepté ne se réécrit pas : une décision qui change donne un nouvel ADR qui remplace l'ancien (statut « Remplacé par ADR-XXXX »).

| # | Décision | Statut |
| --- | --- | --- |
| [0001](0001-vrchat-first-unity-2022-3-22f1.md) | VRChat-first, référence Unity 2022.3.22f1 / SDK Worlds 3.10.7 | Accepté |
| [0002](0002-sqlite-espace-postgresql-standalone.md) | SQLite dans l'espace, PostgreSQL en standalone, migrations parallèles | Accepté |
| [0003](0003-front-back-un-seul-port.md) | Front + back + relais + docs : un serveur Node, un seul port | Accepté |
| [0004](0004-signalisation-integree-et-relais-websocket.md) | Signalisation intégrée par défaut, relais WebSocket en option/auto | Accepté |
| [0005](0005-mesh-webrtc-8-joueurs.md) | Mesh WebRTC P2P, 8 joueurs maximum, pas de SFU | Accepté |
| [0006](0006-decouplage-sdk-prive-ci-publique.md) | Découplage du SDK privé pour une CI publique en paquets publics | Accepté |
| [0007](0007-scp-password-sans-fingerprint.md) | Déploiement SCP par mot de passe, sans fingerprint ni clé SSH | Accepté |
| [0008](0008-restart-api-alwaysdata.md) | Restart du site via l'API REST alwaysdata après déploiement | Accepté |
| [0009](0009-webmcp-couverture-complete.md) | WebMCP : couverture complète de l'UI manuelle, annotations honnêtes | Accepté |
| [0010](0010-typescript-sous-ensemble-udonsharp.md) | TypeScript → Udon# par sous-ensemble documenté, refus explicite | Accepté |
| [0011](0011-placeholders-vrc-udon.md) | Composants VRChat exportés en placeholders documentés | Accepté |
| [0012](0012-documentation-publique-specs-adr-internes.md) | Documentation utilisateur publique sur /docs, specs/ADR hors web | Accepté |
| [0013](0013-un-projet-par-room-solo-non-synchronise.md) | 1 projet par room, projet solo jamais synchronisé, sync remote fluide (ops incrémentales) | Accepté |
| [0014](0014-clone-vscode-meme-origine.md) | Clone VS Code exporté dans le repo, servi sur /vscode même origine, aller-retour des scripts par session localStorage | Accepté |
| [0015](0015-agent-ia-languagemodel-gemini-proxy.md) | Agent IA : LanguageModel Chrome en priorité, proxy Gemini streaming côté serveur (clé en variable d'environnement) ; avis IA locale unique + bloc Réflexion (addendum) | Accepté |
| [0016](0016-ouverture-projet-zip-round-trip.md) | Ouverture d'un projet VRChat/Unity en zip côté client, round-trip exact de notre export, confirmation avant remplacement du contexte courant | Accepté |
| [0017](0017-logo-metadonnees-open-graph.md) | Logo officiel (variante 2 : cube low-poly, casque VR, trois avatars en orbite), méta-données et Open Graph complets, assets publics à URL stable | Accepté |
| [0018](0018-definitions-csharp-udonsharp-generees.md) | Définitions de types Udon# pour le C# direct générées depuis `udon.d.ts` (stubs, catalogue, providers clone + onglet Scripts) | Accepté |
| [0019](0019-simulation-play-interaction-parametrable.md) | Simulation Play des scripts (interpréteur honnête) et interaction paramétrable par objet (méthode, fonction, texte, distance, touche) | Accepté |
| [0020](0020-mode-telephone-spectateur-tablette-pc.md) | Mode téléphone spectateur (vue 3D seule, aucun panneau, édition refusée, Play tactile, Help → documentation) ; tablette (≥ 768 px) = PC | Accepté |
| [0021](0021-pseudo-localstorage-jamais-serveur.md) | Pseudo strictement local (localStorage du navigateur, auto-saisie) ; serveur uniquement pour la présence du créateur synchronisé en room, jamais persisté ni resservi | Accepté |
| [0022](0022-partage-room-par-lien.md) | Partage d'une room par lien `?room=CODE` (menu Multi > Copier le lien de la room, jamais de pseudo dans l'URL, code + pseudo local pré-remplis, jonction au clic Rejoindre) | Accepté |
| [0023](0023-boutons-panneaux-swipe-local.md) | Boutons détachés de fermeture des panneaux gauche/droite/bas (desktop/tablette, swipe, visibles fermés pour rouvrir à la taille précédente), état strictement local jamais synchronisé | Accepté |
| [0024](0024-agentification-multi-orchestrateurs.md) | Agentification multi-orchestrateurs (Claude/Codex/OpenClaw/autres) : source unique AGENTS.md + agents/, miroirs/shims générés, spécialistes utilisant les skills, MCP local zéro secret | Accepté |
| [0025](0025-vrcworld-descriptor-spawn.md) | VRCWorld = Scene Descriptor + spawn (validation unique actionnable, reconnaissance à l'import Unity/JSON, scène de départ et export alignés) | Accepté |
| [0026](0026-pwa-frame-custom-window-controls-overlay.md) | PWA installable (production standalone uniquement) et frame custom Window Controls Overlay, boutons système conservés, service worker d'interface sans cache API/secrets, mise à jour proposée | Accepté (point 4 remplacé par ADR-0027) |
| [0027](0027-frame-custom-barre-titre-separee.md) | Frame custom = barre de titre maison séparée au-dessus des menus inchangés (logo, titre de l'app, projet/room), absente en onglet (aperçu explicite), activation overlay guidée par bandeau chevron ▾ | Accepté (point 2 affichage remplacé par ADR-0028) |
| [0028](0028-custom-topbar-frame-cachee-uniquement.md) | Custom topbar uniquement quand la frame système est cachée (`windowControlsOverlay.visible`) : installée sans overlay = pas de topbar (bandeau chevron), onglet = absente (aperçu explicite), téléphone = jamais | Accepté |
| [0029](0029-rendu-sans-clignotement-shaders-unity-vrchat.md) | Rendu sans clignotement (resize coalescé dans la frame rAF) et shaders Unity/VRChat en catalogue (export .mat honnête, custom ShaderLab) | Accepté |
| [0030](0030-clone-vscode-shaders-ia-frame-custom.md) | Clone VS Code : shaders custom = assets du projet synchronisés par session, panneau assistant IA Ask (défaut)/Agent/Plan avec modèle au choix (locale si compatible, Gemini 4 Hydrogène/Hélium, 3.5 Flash Lite, liste blanche serveur), frame custom draggable visible frame cachée uniquement | Accepté |
| [0031](0031-sol-defaut-damier-udon-typescript.md) | Sol par défaut (nouveaux projets uniquement) : damier gris carrelé façon scène par défaut VRChat, logos Udon et TypeScript en alternance, texture procédurale en code (aucun binaire source), export PNG Assets/Textures + _MainTex, projets existants intacts | Accepté |
| [0032](0032-skin-sol-objets-floor.md) | Skin du sol par défaut appliqué aussi aux objets Floor : preset Floor skinné (tiling 2,5 = carreau de 2 m), Floor existants restés à l'ancien preset exact migrés à la relecture, matériau personnalisé jamais écrasé | Accepté |
| [0033](0033-hierarchie-drag-drop-groupes.md) | Hierarchy Unity-like : drag & drop réordonner (haut/bas) / déposer sur un objet (parenter) / racine (déparenter), groupes Empty parent, transform monde préservé, clavier Alt+flèches, op sync `order`, WebMCP `set_parent` étendu (71 inchangé) | Accepté |
| [0034](0034-import-sans-limite-de-poids-menu-unique.md) | Import de projet Unity sans limite de poids (lecture zip en flux par tranches, zip64, progression), menu Open Project unique dans File | Accepté |
| [0035](0035-boussole-orientation-scene.md) | Boussole d'orientation Unity en haut à droite de la vue Scene : axes X/Y/Z suivant la caméra, clic axe = vue alignée, centre = perspective/orthographique (vraie caméra ortho, Play/VR toujours perspective), glisser = orbiter, desktop/tablette édition uniquement (pas téléphone spectateur), WebMCP `set_editor_view` étendu (71 inchangé) | Accepté |
| [0036](0036-gros-projets-compression-copie-locale.md) | Gros projets : sceneJson/prefabsJson compressés gzip+base64 `gz1:` à la frontière API (stockés opaques, aucune migration), plafonds relevés (16 M car., corps standalone 32 Mio, 413 JSON au lieu de socket détruite/502), retry 502/503/504, copie locale IndexedDB + bandeau Réessayer (projet jamais perdu) | Accepté (précisé par ADR-0037) |
| [0037](0037-projet-solo-local-indexeddb.md) | Projet solo 100 % local (IndexedDB navigateur, propriétaire et invité, aucune action `saveProject`) ; envoi serveur uniquement à la création d'une room en copiant le projet local ; rejoindre = local intact mis de côté, map de la room affichée, retour intact ; migration unique de l'ancien solo serveur puis purge ; loader plein écran après 250 ms, pourcentage réel seulement si octets connus | Accepté |
