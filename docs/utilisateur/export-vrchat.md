# Exporter vers VRChat

L'objectif final : ta map dans VRChat. Le chemin est en deux temps, et il faut être clair dès le départ : **cet éditeur prépare une map prête à builder ; le build, l'upload et la publication se font dans Unity avec le VRChat SDK Worlds**. Aucune publication directe n'est possible depuis le navigateur — c'est une règle de VRChat, pas un choix de l'éditeur.

Versions de référence : **Unity 2022.3.22f1** et **VRChat SDK Worlds 3.10.7** (supportées par VRChat / Creator Companion — pas Unity 6).

## 1. Vérifier ta map : validations et budgets

Ouvre l'onglet **VRChat SDK** (panneau du bas, ou Window > VRChat SDK) :

1. Choisis la **plateforme cible** : PC ou Quest (Android). Les seuils de validation s'adaptent.
2. Lis les **validations** : erreurs (✕, bloquantes pour les boutons Build) et avertissements (⚠).
3. Surveille les **budgets de performance** estimés : triangles, matériaux, lumières temps réel, sources audio, pickups, et le rang estimé PC / Quest (Excellent, Good, Medium, Poor / Very Poor). Le rang réel est calculé par le SDK au build.

### Erreurs bloquantes

- **Aucun VRCWorld** : sans lui, pas de VRC Scene Descriptor ni de spawn — VRChat refusera le build. Ajoute le prefab **VRCWorld** depuis **Project > Packages > VRChat SDK - Worlds > Prefabs** (ou GameObject > VRChat (prêts à poser) > Essentiels VRChat > VRCWorld) : il porte le descriptor et définit le spawn. Un Spawn Point seul ne définit pas le monde.
- **Script attaché introuvable** : un objet référence un script supprimé. Détache-le ou rattache un script existant.
- **Erreurs de scripts** : chaque erreur TypeScript/Udon# est listée avec fichier et ligne. Voir [Scripts](scripts.md).

### Avertissements fréquents

- Plusieurs VRCWorld / Scene Descriptors (un seul attendu, celui du VRCWorld).
- Trop de lumières temps réel : budget conseillé ≤ 8 sur PC, **≤ 2 sur Quest** — préfère l'éclairage baked dans Unity.
- Quest : triangles estimés au-delà d'environ 250 000, ou plus de 30 matériaux (draw calls).
- Plus de 16 sources audio.
- Objet mesh sans Collider : les joueurs passeront au travers.
- VRC Pickup sans Object Sync ou sans Rigidbody : requis par le SDK.
- Miroir hors layer MirrorReflection.
- Udon Behaviour sans script attaché : placeholder exporté.

Les boutons **Build & Test** et **Build & Publish** de l'onglet sont désactivés tant qu'une erreur bloquante subsiste.

## 2. Générer le zip Unity

Clique sur **Builder pour VRChat** (barre d'outils, menu File, ou boutons de l'onglet VRChat SDK). Tu télécharges `<NomDuProjet>-VRChat.zip`, qui contient :

- `Assets/Scenes/<NomDuProjet>.unity` : ta scène en **YAML texte** (Force Text) — hiérarchie, Transforms, état actif, tags, layers, primitives builtin, lumières, caméra + AudioListener, colliders, Rigidbody.
- `Assets/Scenes/<NomDuProjet>.unity.meta` : le GUID stable de la scène.
- `Assets/Materials/Mat_….mat` (+ `.meta`) : un matériau par combinaison shader / couleur / opacité / roughness / metalness / émission / cutoff / tiling (smoothness = 1 − roughness). Standard, Standard (Specular setup) et Unlit/Color sont référencés directement ; les autres shaders (dont VRChat/Mobile) portent un commentaire « Shader visé » avec la marche à suivre dans Unity, propriétés déjà reportées — voir [Matériaux et shaders](shaders.md).
- `Assets/Shaders/<Nom>.shader` (+ `.meta`) : les shaders custom ShaderLab, référencés par GUID depuis leurs matériaux.
- `Assets/Textures/UdonTypeScriptGround.png` (+ `.meta`) : uniquement si un matériau utilise la texture du sol par défaut / des Floor (damier Udon/TypeScript) ; le `.mat` la référence en `_MainTex` avec ton tiling. Copie aussi ce dossier dans Unity.
- `Assets/Scripts/<Nom>.cs` (+ `.meta`) : tes scripts, TypeScript convertis ou Udon# directs. Un script en erreur est remplacé par sa source `.source.txt` et un rapport `ERREURS.txt` — jamais de C# faux.
- `Assets/Prefabs/<Nom>.prefab` (+ `.meta`) : les prefabs de ton projet, en YAML Unity.
- `ProjectSettings/ProjectVersion.txt` : `m_EditorVersion: 2022.3.22f1`, et `ProjectSettings/ProjectSettings.asset` avec le nom du projet.
- `README-VRChat.md` : les étapes d'import ci-dessous, personnalisées avec le nom de ta scène et de ton spawn.
- `<NomDuProjet>.scene.json` : la scène complète réimportable dans cet éditeur.
- `VRChatEditorProject.json` : métadonnées de l'éditeur (Blueprint ID, prefabs) pour **rouvrir ce zip ici même** via **File > Open Project…** en round-trip exact — même scène, scripts attachés, Blueprint ID et prefabs, matériaux relus depuis les `.mat` du zip (un export ancien profite des corrections de couleurs récentes à la réouverture). Unity ignore ce fichier.

### Les placeholders VRChat, en toute honnêteté

Les 42 composants du catalogue (VRChat SDK Worlds, Dynamics PhysBones/Contacts/Constraints, Unity Canvas/TextMeshPro/Animator/Particle System) ne peuvent pas être générés hors du SDK/Unity : à l'export, chacun devient un **MonoBehaviour placeholder documenté** à l'emplacement exact, avec **tous tes réglages** écrits en commentaires (capacity, proximity, poolSize, tags de contact, texte TextMeshPro, pull/spring…). Dans Unity, tu remplaces chaque placeholder par le vrai composant du même nom, puis tu reportes les champs. Les objets prêts à poser composites (escalier, canapé, table…) s'exportent en primitive simple à leurs dimensions.

Exception : un Udon Behaviour **avec script attaché** référence le vrai `.cs` exporté (GUID de son `.meta`) ; le SDK génère le programme UdonSharp depuis ce fichier.

## 3. Importer dans Unity et publier

1. Installe **Unity 2022.3.22f1** et crée un projet **Worlds** via le **VRChat Creator Companion**, qui installe le **VRChat SDK Worlds 3.10.7**. N'ouvre pas le projet avec Unity 6.
2. Copie les dossiers `Assets/Scenes`, `Assets/Materials`, `Assets/Shaders`, `Assets/Scripts`, `Assets/Prefabs` (et `Assets/Textures` s'il est présent) du zip dans le dossier `Assets` de ton projet Unity, **en gardant chaque `.meta` à côté de son asset** (ils portent les GUID ; sans eux, les références cassent).
3. Ouvre `Assets/Scenes/<NomDuProjet>.unity` dans Unity.
4. Glisse le prefab officiel **VRCWorld** depuis `Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs/VRCWorld.prefab` à la place de l'objet placeholder **VRCWorld** (Transform reporté : c'est lui le spawn). Il porte déjà le **VRC Scene Descriptor** : n'ajoute pas de descriptor à la main. Vérifie **Spawns**, **Capacity** et **Respawn Height** (tes valeurs sont en commentaire dans le placeholder).
5. Remplace de la même façon les autres placeholders (Pickup, Mirror, Station…), branche ProTV ou le VRC Video Player sur l'écran vidéo, renseigne World ID du portail et Avatar ID du piédestal si tu en as.
6. Vérifie les **scripts** : le SDK génère chaque programme UdonSharp depuis son `.cs` ; assure-toi que chaque UdonBehaviour pointe sur le bon programme et règle ses champs publics dans l'Inspector. La compilation Udon finale se valide ici.
7. Vérifie les **matériaux et leurs shaders** (commentaires « Shader visé » à brancher en un clic dans le menu Shader du matériau) et remplace-les par les tiens si besoin ; lance un bake Lightmapping si tu veux des lightmaps (l'éclairage exporté n'est pas baké).
8. Menu **VRChat SDK > Show Control Panel** : connecte ton compte, onglet Builder, **Build & Test** pour tester en local dans VRChat, puis **Build & Publish** — en privé d'abord. Un compte VRChat avec un Trust Rank suffisant est requis pour publier.
9. Après le premier publish, note le **Blueprint ID** (`wrld_…`) attribué par le SDK dans l'onglet VRChat SDK de l'éditeur, pour le retrouver plus tard.

## Limites de l'export

- Les modèles/textures importés d'un projet Unity sont réinclus tels quels (fichiers d'origine + `.meta`), et un matériau `.mat` importé non édité est réutilisé tel quel ; édité, un `.mat` équivalent est régénéré. Les primitives créées dans l'éditeur restent les meshes builtin d'Unity. Pas d'Animator exporté. Les **prefabs officiels du SDK** instanciés dans l'éditeur ne sont pas copiés non plus : chaque instance est un placeholder documenté dans la `.unity`, et le README du zip référence le prefab d'origine à glisser depuis `Packages/com.vrchat.worlds/Samples/UdonExampleScene/Prefabs` dans ton projet Unity.
- Les layers sont exportés par index selon la liste de l'éditeur ; si ton projet Unity définit d'autres layers, réassigne-les.
- Les GUID des matériaux et scripts générés sont stables pour un même contenu ; déplacer les fichiers sans leurs `.meta` casse les références.
- Le rang de performance affiché ici est une estimation ; seul le SDK tranche au build.
