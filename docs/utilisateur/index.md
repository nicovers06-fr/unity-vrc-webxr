# Documentation de l'éditeur de map Unity WebXR VRChat

![Logo de l'éditeur : cube low-poly surmonté d'un casque VR, trois avatars boule-à-2-yeux en orbite](/logo.png)

Bienvenue ! Cet éditeur te permet de construire des **maps compatibles VRChat** directement dans ton navigateur, avec une interface calquée sur celle de l'éditeur **Unity** : menus File / Edit / Assets / GameObject / Component / Window / Multi / IA / Help, Hierarchy à gauche, vue Scene au centre, Inspector à droite, Project et Console en bas.

Tu peux éditer **seul**, ou **à plusieurs** dans une room protégée par un code, avec avatars et canal vocal. Tu peux aussi entrer **en VR** depuis un casque Quest, écrire des **scripts TypeScript convertis en Udon#** (ou de l'Udon# direct), piloter l'éditeur avec un **agent WebMCP**, puis **exporter ta map en zip Unity** pour la builder et la publier dans VRChat.

> Versions de référence du projet : **Unity 2022.3.22f1** et **VRChat SDK Worlds 3.10.7** — les versions supportées par VRChat et le Creator Companion. Pas Unity 6 : VRChat ne le supporte pas.

## Par où commencer ?

1. [Démarrage](demarrage.md) — ouvrir l'éditeur, choisir ton pseudo, créer ou rejoindre une room, ou éditer en solo.
2. [L'interface façon Unity](interface.md) — les panneaux, les menus, la barre d'outils, Play / Pause / Step.
3. [Créer et gérer un projet](projet.md) — nouveau projet, sauvegarde, import et export JSON, prefabs.
4. [Objets et composants VRChat](objets-composants.md) — primitives, lumières, spawn, miroir, pickups, stations… et leurs réglages dans l'Inspector.
5. [Matériaux et shaders Unity / VRChat](shaders.md) — catalogue Unity + VRChat/Mobile Quest, propriétés par shader, shader custom ShaderLab, export/import.
7. [Scripts TypeScript et Udon#](scripts.md) — écrire la logique de ta map, l'attacher aux objets, corriger les erreurs.
6. [Multi-joueurs : rooms et vocal](multi-joueurs.md) — inviter des amis avec un code, parler en vocal, régler le relais et le TURN.
8. [VR sur Quest](vr-quest.md) — entrer en VR et utiliser les deux manettes.
9. [Exporter vers VRChat](export-vrchat.md) — validations, budgets, zip Unity, import dans Unity, Build & Test, Build & Publish.
10. [Piloter l'éditeur avec WebMCP](webmcp.md) — les 71 outils qu'un agent peut appeler à ta place.
11. [Agents et orchestrateurs](agents.md) — Claude Code, Codex, OpenClaw et les autres : skills, spécialistes, MCP local.
12. [L'agent IA intégré](ia.md) — menu IA, IA locale de Chrome en priorité, repli Gemini via le serveur.
13. [Raccourcis clavier et souris](raccourcis.md) — la liste complète, y compris sans molette ni clic milieu.
14. [Installer l'application (PWA)](pwa-installation.md) — fenêtre propre, frame custom sur Chrome/Edge bureau, hors-ligne de l'interface, mises à jour proposées.
15. [Auto-hébergement](auto-hebergement.md) — lancer ta propre instance (front + back, un seul port, PostgreSQL).
16. [Dépannage](depannage.md) — les erreurs réelles et comment les résoudre.

## Ce que l'éditeur sait faire, en résumé

- **Édition façon Unity** : Hierarchy avec recherche et menu contextuel, Inspector complet (Transform, matériau, colliders, Rigidbody, lumières, caméra), gizmo déplacer / tourner / redimensionner, snap to grid, undo / redo, duplication, Play / Pause / Step avec physique simple (gravité des Rigidbody) et avatar au spawn.
- **9 prefabs officiels du SDK VRChat Worlds** dans Project > Packages > VRChat SDK - Worlds > Prefabs (VRCWorld, VRCMirror, lecteurs vidéo AVPro/Unity, AvatarPedestal, VRCChair3, VRCPortalMarker, SimplePenSystem, Udon Variable Sync), avec recherche, instanciables d'un double-clic, distincts de tes prefabs personnels.
- **42 objets VRChat prêts à poser** (spawn, miroir, vidéo, portail, bouton, porte, téléporteurs, zones, écrans, panneaux, canapé, lit, escalier, mur, sol, Canvas UI et ses éléments…), plus **42 composants** à ajouter sur n'importe quel objet (SDK Worlds, Dynamics PhysBones/Contacts/Constraints, UI Canvas/Button/Toggle/Slider/Input Field/Dropdown…, Unity Animator/Particle System).
- **Validations et budgets VRChat en continu** : VRCWorld manquant (Scene Descriptor + spawn), colliders oubliés, pickups incomplets, triangles et matériaux estimés, rangs de performance PC et Quest.
- **Multi-joueurs P2P** : rooms protégées par code (`MAP-XXXX-XXXX`), 8 joueurs maximum en mesh WebRTC, avatars « boule à 2 yeux » à la couleur de chaque créateur (aucun pseudo reçu des autres clients), **1 projet par room** synchronisé en quasi temps réel entre participants (ton projet solo n'est jamais synchronisé ni écrasé), vocal client-à-client.
- **VR WebXR** : session immersive sur Quest, rayons de pointage des deux manettes, sélection à la gâchette, saisie au grip, déplacement aux sticks.
- **Scripts** : TypeScript converti en UdonSharp à l'export, ou Udon# direct exporté tel quel, attachés aux objets via leur Udon Behaviour.
- **WebMCP** : 71 outils structurés pour qu'un agent fasse tout ce qui se fait à la main.
- **Agentifié tous orchestrateurs** : Claude Code, Codex, OpenClaw, Copilot, Cursor, Gemini… partagent la même source (`AGENTS.md` + skills + spécialistes), avec un serveur MCP local zéro secret pour lire et vérifier le projet.
- **Agent IA intégré** (menu IA, activable/désactivable, état local) : IA locale de Chrome (LanguageModel) en priorité, repli Gemini en streaming via le serveur, actions sur l'éditeur avec confirmation pour les actions sensibles.
- **Application installable (PWA)** : depuis la production, fenêtre propre avec frame custom (barre de titre maison au-dessus des menus, affichée uniquement quand la frame système est cachée via le chevron ▾ > « Masquer la barre de titre » sur Chrome/Edge bureau — tant qu'on ne cache pas la frame, pas de custom topbar, bandeau d'aide à la place — boutons système conservés), démarrage hors-ligne de l'interface, ouverture des .zip/.unity/.json depuis l'OS, mise à jour proposée par bandeau — voir [Installer l'application (PWA)](pwa-installation.md).
- **Shaders Unity / VRChat** : 31 shaders au catalogue (Standard, Unlit, VRChat/Mobile Quest, Skybox, Particules, UI/Sprites, custom ShaderLab exporté en `.shader`), propriétés par shader dans l'Inspector, validation Quest des shaders non mobiles — voir [Matériaux et shaders](shaders.md).
- **Export Unity** : zip avec scène `.unity` en YAML texte, fichiers `.meta`, matériaux et shaders, scripts et un README d'import pas à pas.

## Limites honnêtes, dès le départ

- Ce n'est **pas tout Unity** : primitives, lumières, caméra, colliders, Rigidbody, prefabs et scripts Udon. Pas d'éditeur Animator/Canvas dédié (ce sont des composants placeholders documentés), pas de terrain sculpté ni d'Animator ; les modèles et textures d'un projet Unity importé sont chargés (FBX/OBJ/glTF, PNG/JPG/TGA/PSD…), mais un `.blend` doit d'abord être exporté en FBX/glTF depuis Blender. Sur **téléphone**, l'éditeur est en mode spectateur (vue 3D seule, aucun panneau, édition des autres visible) ; sur tablette et PC, interface complète et mêmes droits.
- L'export n'est **pas un build VRChat prêt à publier** : le Build & Publish se fait obligatoirement dans Unity avec le SDK Worlds. Les composants VRChat sont exportés en placeholders documentés à brancher dans Unity (voir [Exporter vers VRChat](export-vrchat.md)).
- Le multi est un **mesh P2P limité à 8 joueurs** ; sans serveur TURN, certains réseaux stricts (NAT) peuvent bloquer le vocal direct.
- La VR exige un navigateur et un casque compatibles **WebXR immersive-vr**, en pleine page (voir [VR sur Quest](vr-quest.md)).

Chaque page de cette documentation est aussi disponible en Markdown brut : ajoute `.md` à l'adresse, par exemple `/docs/demarrage.md`.
