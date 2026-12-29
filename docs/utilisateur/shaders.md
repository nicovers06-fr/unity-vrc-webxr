# Matériaux et shaders Unity / VRChat

Chaque objet mesh a un matériau réglable dans l'**Inspector > Mesh Renderer** :
le **shader** (menu déroulant groupé), la couleur, la **texture**
(aucune, ou le damier **Sol Udon / TypeScript** du sol par défaut et des objets **Floor** : gris
carrelé, logos en alternance, généré procéduralement — Color la teinte,
Tiling règle la taille des carreaux), et les propriétés propres au
shader choisi. Le panneau **Project > Materials** liste les matériaux utilisés
avec leur shader ; cliquer une tuile sélectionne un objet qui l'utilise.

> L'aperçu dans la vue Scene est une **approximation** (éclairé, plat,
> transparent, cutout, additif, toon) : le vrai shader Unity/VRChat ne tourne
> pas dans le navigateur, il s'applique dans Unity à partir du matériau exporté.

Les couleurs de matériau importées d'un projet Unity sont relues telles
quelles (Unity les fournit en sRGB, même en projet Linear) : un bouton
vert foncé, un support bois brun ou un dallage granite sans texture dans
Unity gardent exactement cette couleur unie dans l'aperçu, éclairée
façon Unity/VRChat (soleil + ambiant, sans délavage). Si un objet n'a
ni texture ni UV dans le projet source, aucune texture n'est inventée :
c'est sa couleur unie qui fait l'aspect, comme dans VRChat.

## Le catalogue (31 shaders)

- **Unity (Built-in RP)** : `Standard`, `Standard (Specular setup)`,
  `Unlit/Color`, `Unlit/Texture`, `Unlit/Transparent`,
  `Unlit/Transparent Cutout`, `Legacy Shaders/Diffuse`,
  `Legacy Shaders/Transparent/Diffuse`,
  `Legacy Shaders/Transparent/Cutout/Diffuse`, `Mobile/Diffuse`,
  `Mobile/Unlit (Supports Lightmap)`.
- **VRChat Mobile (Quest)** : `VRChat/Mobile/Standard Lite`,
  `VRChat/Mobile/Diffuse`, `VRChat/Mobile/Bumped Diffuse`,
  `VRChat/Mobile/Bumped Mapped Specular`, `VRChat/Mobile/MatCap Lit`,
  `VRChat/Mobile/Toon Lit`, `VRChat/Mobile/Toon Standard`,
  `VRChat/Mobile/Worlds/Supersampled UI`,
  `VRChat/Mobile/Particles/Additive`, `VRChat/Mobile/Particles/Multiply`.
- **Skybox** : `Skybox/Procedural`, `Skybox/6 Sided`, `Skybox/Panoramic`
  (à régler sur le matériau de skybox dans Unity, pas sur un mesh : la
  validation le signale).
- **Particules** : `Particles/Standard Surface`, `Particles/Standard Unlit`,
  `Particles/Alpha Blended`, `Particles/Additive`.
- **UI / Sprites** : `UI/Default`, `Sprites/Default`.
- **Custom ShaderLab** : ton propre shader (voir plus bas).

L'Inspector affiche pour chaque shader un badge **Quest OK (VRChat/Mobile)**
ou **PC**, et une description. Les propriétés affichées dépendent du shader :
opacité, roughness/metalness, émission (couleur + intensité), alpha cutoff,
tiling texture.

## Quest ou PC ?

Sur **Quest/Android**, VRChat n'autorise que les shaders **VRChat/Mobile**
(avatars) et les recommande pour les mondes. L'onglet **VRChat SDK** en
plateforme Quest signale en un seul avertissement les shaders non Quest
utilisés, avec le remplacement conseillé (`VRChat/Mobile/Standard Lite`
remplace `Standard`, `VRChat/Mobile/Toon Lit` remplace `Unlit/Color`).
Le menu **⋮ du Mesh Renderer** propose d'ailleurs « Shader Quest recommandé ».

## Shader custom ShaderLab

Choisis **Custom ShaderLab (.shader)** : un éditeur de code apparaît avec un
template de départ, le nom ShaderLab (`Custom/MonShader`) et un contrôle de
structure (déclaration `Shader "…"`, blocs `Properties`/`SubShader`, accolades).
À l'export, le code part en vrai fichier **`Assets/Shaders/<Nom>.shader`**
(+ `.meta`) et le matériau le référence par son GUID : copie aussi le dossier
`Assets/Shaders` dans ton projet Unity. La compilation réelle se fait dans
Unity ; un shader custom est en pratique **PC uniquement**.

### Créer un shader custom dans le clone VS Code

Ouvre le clone (**Ouvrir dans VSCode**) puis **Fichier > Nouveau shader
custom…** (ou la palette de commandes, ou clic droit sur un dossier de
l'explorateur) : un fichier **`Assets/Shaders/MonShader.shader`** est créé
avec un template ShaderLab Unity/VRChat, ouvert en renommage immédiat,
avec coloration ShaderLab/HLSL, complétion (mots-clés, builtins Unity,
propriétés `_…` du fichier, snippets) et diagnostics de structure.

Le shader revient automatiquement dans le projet (comme les scripts) :
il apparaît dans **Project > Shaders** (double-clic = rouvrir le clone)
et dans l'Inspector, **Mesh Renderer > Custom ShaderLab > Shader du
projet**, pour l'appliquer à un objet. Renommer ou éditer le fichier met
à jour les objets qui l'utilisent ; supprimer le fichier ne casse pas les
matériaux déjà réglés. À l'export, chaque shader du projet part en
`.shader` + `.meta`, même s'il n'est encore appliqué à aucun objet, et le
`.mat` des objets utilisateurs le référence par son GUID.

## Export et import

- `Standard`, `Standard (Specular setup)` et `Unlit/Color` sont référencés
  directement dans le `.mat` (fileID built-in Unity vérifié).
- Les autres shaders — dont les **VRChat/Mobile/\***, dont le GUID dépend du
  package SDK installé — sont exportés avec un commentaire
  « Shader visé : … » et la marche à suivre dans Unity (sélectionner le
  matériau, menu **Shader** > le nom indiqué) ; les propriétés (couleur,
  opacité, metallic, smoothness, émission, cutoff, tiling) sont déjà
  reportées. Aucun GUID n'est inventé.
- À l'**import d'un zip** (File > Open Project…), le shader est reconnu par
  ce commentaire, par le fileID built-in, ou par le GUID d'un `.shader` du zip
  (code custom relu tel quel).

## Par WebMCP

`list_materials` renvoie les matériaux utilisés, **les shaders custom du
projet** (fichier, taille du code, objets utilisateurs) **et le catalogue
complet** (id, nom Unity, groupe, plateforme, propriétés). `set_material`
règle shader,
couleur, opacité, roughness, metalness, émission, cutoff, tiling et le code
custom, avec les mêmes validations que l'Inspector.
