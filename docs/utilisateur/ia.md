# L'agent IA intégré

L'éditeur embarque un **agent IA** que tu actives ou désactives depuis le menu **IA** de la barre de menus (en haut). Il répond à tes questions sur ta map et peut **agir dans l'éditeur** — par exemple « ajoute un cube rouge à côté du spawn » — en utilisant les mêmes outils que WebMCP. Les actions sensibles (suppression, nouveau projet, room, export…) te demandent toujours **confirmation** dans le panneau avant d'être exécutées.

## Activer, désactiver

- **Aucun onglet IA par défaut** : ni au premier lancement, ni après **Window > Réinitialiser la disposition (locale)**, ni dans une ancienne disposition retrouvée au rechargement.
- **IA > Activer l'agent IA** : active l'agent, **sans afficher aucun onglet**. L'activation seule ne place pas le panneau.
- **IA > Afficher le panneau IA** (un seul toggle, coché quand le panneau est affiché ; grisé tant que l'agent est désactivé) : coché, le panneau se place en **onglet de la zone de droite** (avec l'Inspector), déplaçable ensuite de zone en zone en drag & drop comme les autres ; décoché, l'onglet est **retiré** (l'agent reste activé, la conversation est conservée). Changer d'onglet ne perd ni la conversation ni une réponse en cours.
- **IA > Désactiver l'agent IA** : l'agent est **désactivé** — onglet IA retiré, toggle panneau décoché, **aucun appel** à l'IA locale ni à Gemini, **aucun téléchargement** de modèle. Réactivation immédiate depuis le même menu (puis recoche le toggle panneau pour réafficher l'onglet, replacé à droite).
- L'état activé/désactivé est **strictement local** à ton navigateur : il n'est jamais synchronisé avec les autres créateurs d'une room, et chacun décide pour soi.
- Pendant une réponse, le bouton **Stop** arrête le streaming.

## Quelle IA répond ? D'abord celle de Chrome, sinon Gemini

1. **Priorité : l'IA locale de Chrome** (API `LanguageModel`, modèle Gemini Nano intégré au navigateur). Si elle est disponible, tout se passe sur ta machine, en streaming. Au **premier appel**, Chrome télécharge le modèle : la progression s'affiche dans le panneau, une seule fois.
2. **Si l'IA locale est indisponible**, le panneau t'explique **simplement pourquoi** (navigateur qui n'est pas Chrome, version trop ancienne, machine pas assez puissante ou pas assez de place disque, page non sécurisée…) — **une seule fois, au début de la conversation**, jamais répété à chaque message. Si la situation change en cours de conversation (l'IA locale devient disponible, ou cesse de l'être), un **court avis** suffit et s'affiche dans le bloc Réflexion. La bascule sur **Gemini**, via le serveur de l'éditeur, reste automatique et en streaming. Le serveur commence **directement** sur `gemini-4-helium`, avec `gemini-3.5-flash-lite` en backup si helium échoue. Et si un modèle n'envoie **aucun morceau de réponse au bout de 10 secondes**, sa connexion est coupée et le serveur passe automatiquement au backup, sans que tu aies à relancer ta demande ; une fois le premier morceau reçu, la réponse n'est plus coupée sur ce critère, même si la suite prend son temps.

Le badge en haut du panneau indique en permanence quelle IA répond.

## La clé Gemini reste côté serveur

Le repli Gemini passe par une route du serveur auto-hébergé (`POST /ai/chat`, streaming), qui appelle l'API Interactions de Gemini (`model` + `system_instruction` pour le contexte de la scène + `input` en étapes de conversation, `store: false` : rien n'est stocké côté Google) : la clé **GEMINI_API_KEY** est lue dans les **variables d'environnement du serveur** (voir `.env.example`), jamais dans le navigateur, jamais dans le code livré au client, jamais affichée ni journalisée. Si la clé n'est pas configurée sur le serveur, le panneau le dit clairement au lieu d'échouer en silence. Même principe si un modèle termine sans renvoyer le moindre texte : le serveur bascule sur le backup, et si les deux échouent le panneau affiche l'erreur avec le détail brut (statut HTTP renvoyé par Gemini, événements reçus, début du flux) au lieu de rester muet — une capture de ce détail suffit à diagnostiquer.

Deux limites honnêtes :

- **Espace Muse hébergé** : il n'y a pas de route Gemini (pas de clé côté serveur là-bas). Seule l'IA locale de Chrome peut y répondre ; si elle est indisponible, le panneau l'explique. Le repli Gemini fonctionne sur le **serveur auto-hébergé** (production ou ton instance).
- **Quota** : sur un serveur public, qui peut ouvrir l'éditeur peut utiliser le repli Gemini, donc consommer le quota de la clé du propriétaire. Une limite de débit par adresse IP borne les abus ; règle aussi un quota côté Google AI Studio. Sans clé configurée, aucun risque : le repli est simplement désactivé.

## Ce que l'agent peut faire

Il connaît l'état de ta scène (objets, sélection, scripts, contexte solo ou room) et dispose des **71 outils de l'éditeur** (les mêmes que [WebMCP](webmcp.md)) : créer, déplacer, colorer, dupliquer, attacher des scripts, ouvrir un projet zip, valider pour VRChat, changer la disposition des panneaux… Les erreurs sont en français simple, avec le détail brut dépliable et copiable.

## Le bloc Réflexion

Tout ce que l'agent fait **avant sa réponse finale** — statuts (quelle IA répond, bascule de modèle), appels d'outils et leurs résultats, étapes intermédiaires, courts avis — est regroupé dans un bloc **Réflexion** dépliable, au-dessus de la réponse :

- **Pendant que l'agent travaille**, le bloc est **déplié par défaut** : tu vois les actions en direct, outil par outil.
- **Une fois la réponse finale arrivée**, le bloc se **replie par défaut** pour laisser la conversation lisible ; la réponse finale, elle, reste toujours visible hors du bloc.
- Tu peux **déplier/replier manuellement** le bloc à tout moment en cliquant sur son en-tête (le nombre d'étapes y est indiqué). Le détail brut de chaque action reste dépliable et copiable à l'intérieur.
- La **confirmation d'action sensible** reste affichée hors du bloc, bien visible, tant que tu n'as pas répondu.

## L'assistant IA du clone VS Code

Le clone de VS Code a son propre panneau assistant, comme le vrai VS Code :
icône étincelles dans la barre d'activité, **Ctrl+Alt+I**, menu
**Affichage** ou palette de commandes. Chat latéral avec historique des
conversations (conservé dans ton navigateur), streaming, bloc Réflexion,
bouton Stop, et le fichier actif joint au contexte (retirable).

Deux sélecteurs dans le compositeur, comme dans l'original :

- **Mode** — **Ask** (par défaut) : répond sans modifier aucun fichier.
  **Plan** : produit un plan détaillé, sans rien appliquer. **Agent** :
  peut créer et modifier les fichiers du projet (scripts, shaders), avec
  les actions visibles dans la Réflexion et **confirmation avant
  suppression, renommage ou écrasement** d'un fichier.
- **Modèle** — **IA locale (Chrome)**, uniquement si ton navigateur est
  compatible (sinon l'option est grisée avec la raison), **Gemini 4
  Hydrogène**, **Gemini 4 Hélium**, **Gemini 3.5 Flash Lite**. Par défaut,
  automatique : locale si compatible, sinon Hélium. Si le modèle choisi
  échoue ou reste muet 10 secondes, le serveur bascule sur le suivant
  (Hydrogène → Hélium → Flash Lite) et la Réflexion te le signale.

Les modèles Gemini passent par le même proxy serveur que l'éditeur (clé
côté serveur uniquement, liste blanche de modèles côté serveur) : sans
clé configurée, le panneau l'explique clairement. Dans l'espace Muse
hébergé, le clone n'est pas servi : ce panneau vit sur le serveur
auto-hébergé (production ou ton instance).
