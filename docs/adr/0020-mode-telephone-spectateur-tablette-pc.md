# ADR-0020 — Mode téléphone spectateur, tablette = PC

Statut : Accepté (2026-12-27).

## Contexte

Demande du propriétaire : « En mode mobile, je ne dois voir que la vue 3D en mode édition ou en mode play mais je dois être spectateur en mode édition je ne dois pas pouvoir éditer mais seulement voir l'édition des autres ! Je ne dois pas non plus avoir les panneaux ! Seulement en mobile ! En tablette j'ai les même droits et je vois la même chose que sur pc », plus « Éventuellement le menu help avec au moins le lien vers la documentation ».

L'ancien comportement mettait tout écran ≤ 820 px (donc les tablettes portrait) en panneaux mobiles superposés, avec édition complète : contraire à la demande sur les deux points.

## Décision

**Seuil téléphone/tablette** (`client/src/phoneMode.ts`, `PHONE_MEDIA_QUERY`, testé par `client/test-phone-mode.ts`) : un appareil est « téléphone » si la largeur du viewport est **< 768 px CSS**, ou si le pointeur principal est tactile (`pointer: coarse`) **et** la hauteur est **≤ 500 px CSS** (téléphone en paysage, ex. 844×390). Une tablette (≥ 768 px en portrait, hauteur > 500 px en paysage, ex. 820×1180 / 1180×820) n'est jamais « téléphone » : même interface et mêmes droits que le PC. Une fenêtre de bureau étroite (< 768 px) passe aussi en spectateur : comportement sûr. Le mode suit le viewport en direct (`matchMedia`) : rotation ou redimensionnement basculent sans recharger. Le breakpoint CSS des panneaux (`theme.css`) est aligné sur la même requête (l'ancien 820 px est abandonné).

**Téléphone : vue 3D plein écran seule.** Aucun panneau (Hierarchy/Inspector/Project/Console/VRChat SDK/Room/Scripts/IA), aucun menu d'édition, aucune barre d'outils ni barre de statut. Barre minimale : bascule **Édition / Play**, indicateur room/présence (code + joueurs, ou Solo + nom du projet), micro et quitter la room si en room, **Rejoindre** si solo, bouton **Help (?)** ouvrant une feuille minimale avec le lien vers la documentation `/docs`. L'écran d'accueil téléphone ne propose que rejoindre une room (code) ou regarder en solo : pas de création de room.

**Édition téléphone = spectateur strict.** Gardes centrales, pas seulement UI masquée :

- `mutate()` / `setScene()` (hors `remote`) refusent toute mutation locale du projet ; création/suppression/duplication/undo/redo/scripts/prefabs/import/nouveau projet refusés ; sélection et gizmo coupés dans `Editor3D` (`setSpectator`, saisie VR comprise) ; raccourcis d'édition clavier ignorés.
- **Aucune op P2P, aucune sauvegarde** : l'autosave (solo, diffusion ops, snapshot room) est désactivée sur téléphone, y compris les timers déjà planifiés avant une bascule ; `saveLocal`, le flush de sortie de room et la persistance du solo avant de rejoindre sont neutralisés ; création de room refusée.
- **Réception intacte** : ops incrémentales, projet complet, resynchronisation serveur, avatars/nametags et vocal (si actif) s'appliquent comme avant — le téléphone voit l'édition des autres en direct, sans jamais renvoyer d'écho.
- **WebMCP / agent IA** : lectures autorisées ; seules les actions non éditantes passent (caméra, `set_play_state`, `interact_object`, `join_room`, `leave_room`, `set_microphone`) ; toute édition est refusée avec le message spectateur (`phoneWebMcpBlocked`). `get_editor_state` expose `deviceMode: "phone-spectator" | "tablet-pc-editor"` et `spectator`.

**Play téléphone = tactile.** Toucher un objet interactif déclenche sa fonction selon ses réglages (méthode clic), glisser pour regarder, joystick virtuel pour marcher, bouton Saut ; proximité/regard/touche clavier restent gérés par la simulation. Les mutations Play restent locales et restaurées au Stop, jamais diffusées (ADR-0019).

**Tablette et PC inchangés** : éditeur complet, droits complets, disposition locale et docking comme avant.

## Conséquences

- Un téléphone ne peut ni créer de room ni éditer : il rejoint une room créée depuis tablette/PC, ou regarde/joue son projet solo en lecture seule.
- La présence du spectateur (avatar, pseudo, micro) reste visible des autres créateurs ; il compte dans les 8 joueurs du mesh.
- Tests : `client/test-phone-mode.ts` (seuil 390/768/820/paysage, politique WebMCP) + probe navigateur aux largeurs 390 px (aucun panneau, tentative d'édition impossible, Help → documentation), 820 px et desktop (panneaux présents), réception d'une op distante visible sur téléphone.

## Alternatives envisagées

- Seuil unique à 820 px (ancien CSS) : mettait les tablettes portrait en mode mobile, explicitement refusé.
- Masquer seulement les panneaux sans gardes : l'édition resterait possible via clavier, WebMCP, IA ou autosave d'écho — spectateur non strict, rejeté.
- Lecture seule côté serveur par rôle : le modèle de room est un code partagé sans rôles (ADR-0005/0013) ; la restriction demandée est par appareil, pas par identité. Les gardes client couvrent toutes les voies d'édition de l'application.
