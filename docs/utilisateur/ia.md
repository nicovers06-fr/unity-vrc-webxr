# L'agent IA intégré

L'éditeur embarque un **agent IA** que tu actives ou désactives depuis le menu **IA** de la barre de menus (en haut). Il répond à tes questions sur ta map et peut **agir dans l'éditeur** — par exemple « ajoute un cube rouge à côté du spawn » — en utilisant les mêmes outils que WebMCP. Les actions sensibles (suppression, nouveau projet, room, export…) te demandent toujours **confirmation** dans le panneau avant d'être exécutées.

## Activer, désactiver

- **IA > Activer l'agent IA** : le panneau de chat s'ouvre dans son **onglet IA, en zone de droite par défaut** (avec l'Inspector). Cet onglet se déplace ensuite de zone en zone en drag & drop comme les autres ; **Window > Réinitialiser la disposition (locale)** le remet à droite. Changer d'onglet ne perd ni la conversation ni une réponse en cours.
- **IA > Ouvrir / Fermer l'onglet IA** : amène l'onglet IA au premier plan là où il est docké, ou revient à un autre onglet de sa zone (l'agent reste activé).
- **IA > Agent IA activé** (recliquer) : l'agent est **désactivé** — onglet fermé, **aucun appel** à l'IA locale ni à Gemini, **aucun téléchargement** de modèle. Réactivation immédiate depuis le même menu.
- L'état activé/désactivé est **strictement local** à ton navigateur : il n'est jamais synchronisé avec les autres créateurs d'une room, et chacun décide pour soi.
- Pendant une réponse, le bouton **Stop** arrête le streaming.

## Quelle IA répond ? D'abord celle de Chrome, sinon Gemini

1. **Priorité : l'IA locale de Chrome** (API `LanguageModel`, modèle Gemini Nano intégré au navigateur). Si elle est disponible, tout se passe sur ta machine, en streaming. Au **premier appel**, Chrome télécharge le modèle : la progression s'affiche dans le panneau, une seule fois.
2. **Si l'IA locale est indisponible**, le panneau t'explique **simplement pourquoi** (navigateur qui n'est pas Chrome, version trop ancienne, machine pas assez puissante ou pas assez de place disque, page non sécurisée…) puis bascule automatiquement sur **Gemini**, via le serveur de l'éditeur, toujours en streaming. Les modèles sont essayés dans cet ordre : `gemini-4-hydrogen`, puis `gemini-4-helium`, puis `gemini-3.5-flash-lite` si le précédent échoue.

Le badge en haut du panneau indique en permanence quelle IA répond.

## La clé Gemini reste côté serveur

Le repli Gemini passe par une route du serveur auto-hébergé (`POST /ai/chat`, streaming) : la clé **GEMINI_API_KEY** est lue dans les **variables d'environnement du serveur** (voir `.env.example`), jamais dans le navigateur, jamais dans le code livré au client, jamais affichée ni journalisée. Si la clé n'est pas configurée sur le serveur, le panneau le dit clairement au lieu d'échouer en silence.

Deux limites honnêtes :

- **Espace Muse hébergé** : il n'y a pas de route Gemini (pas de clé côté serveur là-bas). Seule l'IA locale de Chrome peut y répondre ; si elle est indisponible, le panneau l'explique. Le repli Gemini fonctionne sur le **serveur auto-hébergé** (production ou ton instance).
- **Quota** : sur un serveur public, qui peut ouvrir l'éditeur peut utiliser le repli Gemini, donc consommer le quota de la clé du propriétaire. Une limite de débit par adresse IP borne les abus ; règle aussi un quota côté Google AI Studio. Sans clé configurée, aucun risque : le repli est simplement désactivé.

## Ce que l'agent peut faire

Il connaît l'état de ta scène (objets, sélection, scripts, contexte solo ou room) et dispose des **66 outils de l'éditeur** (les mêmes que [WebMCP](webmcp.md)) : créer, déplacer, colorer, dupliquer, attacher des scripts, valider pour VRChat, changer la disposition des panneaux… Chaque action exécutée s'affiche dans le panneau avec son résultat ; les erreurs sont en français simple, avec le détail brut dépliable et copiable.
