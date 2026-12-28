# Dépannage

Les erreurs ci-dessous sont celles que l'éditeur affiche réellement, en français, dans les bandeaux de notice et l'onglet **Console**. Commence toujours par lire le message : il dit quoi corriger.

## Démarrage et sauvegarde

**Le bouton « Créer une room » est désactivé.**
Le pseudo est vide. Choisis un pseudo (24 caractères maximum) : il est mémorisé dans ton navigateur pour la prochaine fois, et aucun autre client ne le reçoit (les autres créateurs s'affichent en « Créateur » avec leur couleur).

**« Sauvegarde du projet réservée au propriétaire » / mon projet n'est pas retrouvé.**
Ton projet solo vit dans l'IndexedDB de **ce navigateur** (et de cette origine) : un autre navigateur, un autre profil ou un nettoyage des données de site ne le retrouvera pas. Pour le transférer ou le mettre en sécurité, exporte-le : **File > Save As…** (JSON réimportable) ou **Builder pour VRChat** (zip). Voir [Démarrage](demarrage.md).

**« Serveur injoignable : vérifie ta connexion puis réessaie. »**
L'API des rooms/workspace ne répond pas : connexion coupée, ou serveur arrêté. L'édition solo continue de fonctionner ; réessaie la sauvegarde ou la room quand le serveur répond. Sur ta propre instance, `GET /health` dit ce qui va et ce qui ne va pas.

**« Base PostgreSQL non configurée / injoignable » (auto-hébergement).**
`DATABASE_URL` est absente ou la base ne répond pas. Front, documentation et relais restent actifs, les rooms sont désactivées. Renseigne `DATABASE_URL` dans `.env` (voir `.env.example`), ou lance la base locale `docker compose up -d`. La reprise est automatique dès que la base répond.

## Rooms et vocal

**« Room introuvable : vérifie le code. »**
Le code saisi ne correspond à aucune room : faute de frappe, ou room créée sur une autre instance (le code n'existe que sur le serveur où la room a été créée). Le format est `MAP-XXXX-XXXX`.

**« Room pleine (max 8 joueurs en mesh P2P). »**
Huit joueurs sont déjà là. Le mesh WebRTC connecte chacun à tous les autres : au-delà, il faudrait une autre architecture. Crée une deuxième room ou attends un départ.

**« Choisis un pseudo avant de rejoindre la room. » / « Code de room manquant ».**
Remplis le pseudo, et le code pour rejoindre. Depuis WebMCP, passe les paramètres `pseudo` et `code`.

**« Micro refusé ou indisponible : vocal sortant désactivé… »**
Le navigateur a refusé l'accès au micro, ou aucun micro n'est disponible. Tu peux toujours entendre les autres. Autorise le micro pour ce site dans les réglages du navigateur, vérifie le périphérique, puis réactive le micro. Le HTTPS est requis pour le micro.

**« Connexion P2P échouée (NAT strict ?)… »**
Ton réseau bloque la connexion directe entre navigateurs. Présence et scène restent synchronisées via le serveur ; seul le vocal direct peut échouer. Solution : renseigner un serveur **TURN** dans **Edit > Preferences…** (URL, utilisateur, mot de passe), puis rejoindre à nouveau la room. Voir [Multi-joueurs](multi-joueurs.md).

**« Relais WebSocket injoignable : la signalisation intégrée prend le relais. »**
L'URL de relais configurée dans Preferences ne répond pas. La room continue en signalisation intégrée. Corrige l'URL `wss://…` ou vide le champ pour revenir au défaut.

**Je ne vois pas les modifications des autres / la scène a été remplacée.**
En multi, le projet de la room est synchronisé en quasi temps réel (changements incrémentaux P2P) et la dernière version gagne si deux joueurs modifient le même objet en même temps. Rejoindre une room charge son projet propre : ton projet solo n'est pas écrasé, il est mis de côté et restauré quand tu quittes la room (vérifie le contexte affiché dans la barre de statut : Solo ou Room + code). Si une resynchronisation te semble nécessaire, quitte et rejoins la room : tu recharges le projet de la room à jour depuis le serveur.

## VR

**« La VR immersive est bloquée dans cette fenêtre… »**
L'éditeur est affiché dans une fenêtre intégrée (iframe) sans la permission WebXR du navigateur. Ouvre l'éditeur **en pleine page dans le navigateur du casque**, rejoins ta room avec le même code, puis **Entrer en VR**. L'erreur brute du navigateur est conservée dans la Console, sous le message en français.

**WebXR non supporté.**
Le navigateur ou l'appareil ne propose pas de session immersive-vr. Utilise le navigateur du Quest, en HTTPS, en pleine page. L'édition bureau reste complète.

**En VR, je n'ai aucun contrôle.**
Vérifie que les manettes sont éveillées, suivies par le casque et dans le champ des caméras. Les rayons de pointage des deux mains doivent être visibles dès l'entrée. Sors de la session et rentre si besoin. Rappel des contrôles : gâchette sélectionner, grip saisir, stick gauche se déplacer, stick droit tourner/monter-descendre — voir [VR sur Quest](vr-quest.md).

## Objets, validations, export

**Les boutons Build sont désactivés.**
Une erreur bloquante subsiste dans l'onglet **VRChat SDK** : le plus souvent aucun **VRCWorld** (descriptor + spawn). Ajoute le prefab **VRCWorld** depuis **Project > Packages > VRChat SDK - Worlds > Prefabs**, corrige les erreurs ✕, puis réessaie.

**« … : pas de Collider — les joueurs passeront au travers. »**
Ajoute un collider via Component > Physics, ou le champ Type de collider dans l'Inspector. Miroir et écran vidéo sont exemptés volontairement.

**« VRC Pickup sans VRC Object Sync / sans Rigidbody ».**
Un pickup exige les trois : VRC Pickup + VRC Object Sync + Rigidbody (+ Collider). Ajoute les composants manquants via Component.

**Mon objet a disparu de l'export / des budgets.**
Il est probablement désactivé (œil barré dans la Hierarchy). Les objets inactifs sont exportés comme inactifs et exclus des budgets. Réactive-le.

**Dans Unity, des composants « script manquant ».**
C'est attendu pour les composants VRChat : ce sont les placeholders documentés de l'export. Remplace chacun par le vrai composant du SDK Worlds du même nom et reporte les champs écrits en commentaire. Le `README-VRChat.md` du zip détaille les étapes. Voir [Exporter vers VRChat](export-vrchat.md).

**Dans Unity, les matériaux sont roses / références cassées.**
Les fichiers `.meta` n'ont pas suivi leurs assets, ou les dossiers n'ont pas été copiés au bon endroit. Recopie `Assets/Scenes`, `Assets/Materials` et `Assets/Scripts` du zip dans le `Assets` du projet, `.meta` compris.

## Import

**« Fichier .unity binaire (ou non-YAML)… »**
Ta scène Unity est sérialisée en binaire. Dans Unity : Project Settings > Editor > Asset Serialization = **Force Text**, réenregistre la scène, puis réimporte le `.unity`.

**« JSON de scène invalide… »**
Le fichier n'est pas un JSON de scène de cet éditeur (champ `objects` manquant, ou JSON illisible). Réexporte depuis **File > Save As…** et réimporte ce fichier.

**« Aucun GameObject trouvé dans ce .unity YAML. »**
Le fichier est du YAML mais ne contient aucun GameObject reconnu : vérifie que c'est bien une scène, pas un prefab ou un asset isolé.

## Scripts

**Erreurs de conversion TypeScript avec numéros de ligne.**
C'est le comportement voulu : toute construction hors du sous-ensemble supporté est signalée en français, jamais convertie en C# faux. Le message dit quoi faire (par exemple remplacer `map/filter` par une boucle `for`, tester `!= null` au lieu de `?.`, typer un paramètre). Détail du sous-ensemble dans [Scripts](scripts.md). Si le besoin dépasse le sous-ensemble, écris en Udon# direct.

**Le zip contient `ERREURS.txt` au lieu de mon `.cs`.**
Ton script avait des erreurs au moment de l'export : sa source et le rapport d'erreurs partent à la place du C#. Corrige dans l'onglet Scripts (bouton **Voir le C# généré** pour vérifier), puis réexporte.

**« La classe s'appelle X mais le script Y » (avertissement).**
Unity exige classe = fichier : le zip contiendra `X.cs`. Renomme le script dans l'éditeur pour aligner les noms.

**Unity refuse le programme Udon.**
La compilation Udon finale se valide dans Unity : lis l'erreur du SDK, corrige le `.ts` ici (ou le `.cs` direct), réexporte et remplace le fichier dans Unity. N'édite pas un `.cs` généré depuis TypeScript à la main.

## WebMCP

**« WebMCP indisponible dans ce navigateur… »**
Ton navigateur n'expose pas l'API WebMCP (expérimentale). L'édition manuelle fonctionne normalement ; la liste des 71 outils reste visible dans **Help > Outils WebMCP**. Pour piloter l'éditeur par un agent, utilise un navigateur compatible WebMCP (par exemple Chrome avec le flag WebMCP).

**Un outil consequential est refusé par mon client.**
C'est la protection prévue : suppression, nouveau projet, export, room, micro, VR demandent une confirmation explicite côté client/agent. Confirme l'appel si c'est bien ce que tu veux.

## Auto-hébergement

**« Le back tourne, le front n'est pas encore buildé » (503 sur /).**
`client/dist` est absent. Une seule fois, à la racine : `bun install` puis `bun run build:client`, puis relance `node server/standalone.mjs`.

**Le déploiement ne prend pas la nouvelle version.**
Après un déploiement par fichiers, le processus Node doit redémarrer pour charger le nouveau code (front, documentation et serveur). Redémarre le site dans ton hébergeur, puis vérifie `GET /health` (le champ `frontBundle` donne le bundle front et la version du service worker réellement servis) et `GET /docs`.

**« Ça a rien changé » après un correctif d'import.**
Deux causes fréquentes, toutes les deux signalées dans l'éditeur : 1) ton projet déjà importé se rouvre tel quel — les correctifs d'import ne s'appliquent qu'en **réimportant le zip** (bandeau « L'import a été amélioré », réimport en un clic si ton zip source est conservé dans ce navigateur) ; 2) ton navigateur sert encore l'ancien bundle — le bandeau **« Nouvelle version, recharger »** purge les caches et recharge. Vérifie la version affichée dans la barre de statut ou **Help > À propos** (éditeur + importeur).

**`/docs` répond 404 sur mon instance.**
La documentation utilisateur (`docs/utilisateur/`) n'est pas présente à côté du serveur, ou l'instance tourne une ancienne version. Déploie un bundle à jour : il inclut la documentation, et `/health` indique `docs: true` quand elle est servie.
