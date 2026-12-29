// Catalogue des shaders Unity / VRChat (source unique) : Inspector,
// aperçu Scene (Editor3D), export .mat, import zip, validations Quest et
// outil WebMCP set_material lisent tous ce catalogue. Ajouter un shader =
// une entrée ici.
//
// Référence : Unity 2022.3.22f1 (Built-in Render Pipeline, celui de
// VRChat) + shaders VRChat/Mobile du SDK Worlds (les seuls autorisés sur
// Quest/Android pour les avatars, recommandés pour les mondes Quest).
//
// Export .mat : Unity référence un shader par fileID+GUID, jamais par son
// nom. Seuls les fileID built-in vérifiés sont écrits tels quels
// (Standard 46, Standard (Specular setup) 10752, Unlit/Color 10755,
// guid built-in 0000000000000000f000000000000000). Pour les autres —
// dont tous les VRChat/Mobile, dont le GUID dépend du package SDK
// installé — le .mat exporté porte un commentaire « Shader visé : … »
// avec la marche à suivre dans Unity et référence Standard en attendant,
// propriétés déjà reportées : jamais un GUID inventé qui pointerait sur
// un mauvais shader en silence. Le shader custom ShaderLab, lui, part
// en vrai fichier .shader + .meta et le .mat le référence par son GUID.
// L'import zip reconnaît le shader par le commentaire « Shader visé »,
// par le fileID built-in connu, ou par le GUID d'un .shader du zip.

import { DEFAULT_FLOOR_TILING, DEFAULT_GROUND_TEXTURE_ID } from "./groundTexture";

export type ShaderGroup =
  | "Unity (Built-in RP)"
  | "VRChat Mobile (Quest)"
  | "Skybox"
  | "Particules"
  | "UI / Sprites"
  | "Custom";

// Famille d'aperçu dans la Scene (approximation honnête, pas le vrai
// shader Unity) : lit = MeshStandardMaterial, unlit = couleur plate,
// transparent/cutout/additive = blending, toon = plat + émission légère.
export type ShaderPreview = "lit" | "unlit" | "transparent" | "cutout" | "additive" | "toon" | "custom";

// Propriétés éditables dans l'Inspector pour ce shader (en plus de la
// couleur, toujours présente). roughness/metalness vivent sur l'objet
// (compatibilité), le reste dans MaterialSettings.
export type ShaderProp = "opacity" | "emission" | "metallic" | "smoothness" | "cutoff" | "tiling";

export interface ShaderSpec {
  id: string;
  /** Nom exact dans le menu Shader d'Unity. */
  name: string;
  group: ShaderGroup;
  description: string;
  preview: ShaderPreview;
  props: ShaderProp[];
  /** "quest" = VRChat/Mobile (OK Quest), "pc" = PC uniquement/recommandé PC. */
  platform: "quest" | "pc";
  /** fileID built-in vérifié (guid f000…), si connu. */
  builtinFileId?: number;
}

export const BUILTIN_SHADER_GUID = "0000000000000000f000000000000000";

export const SHADER_CATALOG: ShaderSpec[] = [
  // ---- Unity Built-in RP ----
  {
    id: "standard", name: "Standard", group: "Unity (Built-in RP)", platform: "pc",
    preview: "lit", props: ["opacity", "emission", "metallic", "smoothness", "tiling"],
    builtinFileId: 46,
    description: "Shader PBR par défaut d'Unity : couleur, metallic, smoothness, émission. Sur Quest, préfère VRChat/Mobile/Standard Lite.",
  },
  {
    id: "standard-specular", name: "Standard (Specular setup)", group: "Unity (Built-in RP)", platform: "pc",
    preview: "lit", props: ["opacity", "emission", "smoothness", "tiling"],
    builtinFileId: 10752,
    description: "Variante spéculaire du Standard (couleur spéculaire au lieu du metallic). Aperçu approché comme le Standard.",
  },
  {
    id: "unlit-color", name: "Unlit/Color", group: "Unity (Built-in RP)", platform: "pc",
    preview: "unlit", props: [],
    builtinFileId: 10755,
    description: "Couleur plate sans éclairage : néons, repères, fonds. Très léger, mais pas dans la liste VRChat/Mobile Quest.",
  },
  {
    id: "unlit-texture", name: "Unlit/Texture", group: "Unity (Built-in RP)", platform: "pc",
    preview: "unlit", props: ["tiling"],
    description: "Texture sans éclairage (la texture se branche dans Unity ; ici la couleur sert d'aperçu).",
  },
  {
    id: "unlit-transparent", name: "Unlit/Transparent", group: "Unity (Built-in RP)", platform: "pc",
    preview: "transparent", props: ["opacity", "tiling"],
    description: "Transparent sans éclairage : vitres teintées, hologrammes, zones.",
  },
  {
    id: "unlit-transparent-cutout", name: "Unlit/Transparent Cutout", group: "Unity (Built-in RP)", platform: "pc",
    preview: "cutout", props: ["cutoff", "tiling"],
    description: "Alpha test sans éclairage : feuillage, grilles, panneaux découpés (texture à brancher dans Unity).",
  },
  {
    id: "legacy-diffuse", name: "Legacy Shaders/Diffuse", group: "Unity (Built-in RP)", platform: "pc",
    preview: "lit", props: ["tiling"],
    description: "Ancien shader diffus Lambert, simple et léger.",
  },
  {
    id: "legacy-transparent-diffuse", name: "Legacy Shaders/Transparent/Diffuse", group: "Unity (Built-in RP)", platform: "pc",
    preview: "transparent", props: ["opacity", "tiling"],
    description: "Diffus transparent hérité.",
  },
  {
    id: "legacy-cutout-diffuse", name: "Legacy Shaders/Transparent/Cutout/Diffuse", group: "Unity (Built-in RP)", platform: "pc",
    preview: "cutout", props: ["cutoff", "tiling"],
    description: "Diffus alpha-test hérité.",
  },
  {
    id: "mobile-diffuse", name: "Mobile/Diffuse", group: "Unity (Built-in RP)", platform: "pc",
    preview: "lit", props: ["tiling"],
    description: "Diffus optimisé mobile d'Unity (à ne pas confondre avec VRChat/Mobile/*, les seuls autorisés Quest côté VRChat).",
  },
  {
    id: "mobile-unlit-lightmap", name: "Mobile/Unlit (Supports Lightmap)", group: "Unity (Built-in RP)", platform: "pc",
    preview: "unlit", props: ["tiling"],
    description: "Unlit mobile compatible lightmap : fonds bakés très légers.",
  },
  // ---- VRChat Mobile (Quest) ----
  {
    id: "vrc-standard-lite", name: "VRChat/Mobile/Standard Lite", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "lit", props: ["opacity", "emission", "metallic", "smoothness", "tiling"],
    description: "Équivalent Quest du Standard Unity (BRDF simplifié, diffuse/normal/metallic/émission) : le choix par défaut pour un monde Quest.",
  },
  {
    id: "vrc-diffuse", name: "VRChat/Mobile/Diffuse", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "lit", props: ["tiling"],
    description: "Diffus simple autorisé Quest : surfaces mates sans reflets.",
  },
  {
    id: "vrc-bumped-diffuse", name: "VRChat/Mobile/Bumped Diffuse", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "lit", props: ["tiling"],
    description: "Diffus + normal map autorisé Quest (normal map à brancher dans Unity).",
  },
  {
    id: "vrc-bumped-specular", name: "VRChat/Mobile/Bumped Mapped Specular", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "lit", props: ["smoothness", "tiling"],
    description: "Diffus + normal + spéculaire autorisé Quest.",
  },
  {
    id: "vrc-matcap-lit", name: "VRChat/Mobile/MatCap Lit", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "lit", props: ["tiling"],
    description: "Éclairage MatCap autorisé Quest (texture MatCap à brancher dans Unity ; aperçu lit approché).",
  },
  {
    id: "vrc-toon-lit", name: "VRChat/Mobile/Toon Lit", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "toon", props: ["tiling"],
    description: "Plat sans aucun shading, autorisé Quest : style cartoon/flat très léger.",
  },
  {
    id: "vrc-toon-standard", name: "VRChat/Mobile/Toon Standard", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "toon", props: ["opacity", "emission", "tiling"],
    description: "Toon moderne du SDK (remplaçant recommandé sur Quest, SDK ≥ 3.8.1) : rampes d'ombre, émission. Aperçu plat approché.",
  },
  {
    id: "vrc-supersampled-ui", name: "VRChat/Mobile/Worlds/Supersampled UI", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "unlit", props: ["opacity"],
    description: "Shader UI des mondes VRChat : texte d'interface plus net, pensé pour les panneaux interactifs.",
  },
  {
    id: "vrc-particles-additive", name: "VRChat/Mobile/Particles/Additive", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "additive", props: ["opacity"],
    description: "Particules additives autorisées Quest (étincelles, halos).",
  },
  {
    id: "vrc-particles-multiply", name: "VRChat/Mobile/Particles/Multiply", group: "VRChat Mobile (Quest)", platform: "quest",
    preview: "transparent", props: ["opacity"],
    description: "Particules multiply autorisées Quest (fumées sombres).",
  },
  // ---- Skybox ----
  {
    id: "skybox-procedural", name: "Skybox/Procedural", group: "Skybox", platform: "pc",
    preview: "unlit", props: ["emission"],
    description: "Ciel procédural Unity (soleil, atmosphère). À mettre sur un matériau de skybox (Window > Rendering > Lighting), pas sur un mesh ordinaire.",
  },
  {
    id: "skybox-6sided", name: "Skybox/6 Sided", group: "Skybox", platform: "pc",
    preview: "unlit", props: [],
    description: "Skybox cubemap 6 faces (textures à brancher dans Unity).",
  },
  {
    id: "skybox-panoramic", name: "Skybox/Panoramic", group: "Skybox", platform: "pc",
    preview: "unlit", props: [],
    description: "Skybox panoramique équirectangulaire (texture à brancher dans Unity).",
  },
  // ---- Particules Unity ----
  {
    id: "particles-standard-surface", name: "Particles/Standard Surface", group: "Particules", platform: "pc",
    preview: "transparent", props: ["opacity", "emission", "metallic", "smoothness"],
    description: "Particules éclairées façon Standard (fumées volumétriques douces).",
  },
  {
    id: "particles-standard-unlit", name: "Particles/Standard Unlit", group: "Particules", platform: "pc",
    preview: "transparent", props: ["opacity", "emission"],
    description: "Particules unlit avec blending réglable dans Unity.",
  },
  {
    id: "particles-alpha-blended", name: "Particles/Alpha Blended", group: "Particules", platform: "pc",
    preview: "transparent", props: ["opacity"],
    description: "Particules alpha-blended classiques.",
  },
  {
    id: "particles-additive", name: "Particles/Additive", group: "Particules", platform: "pc",
    preview: "additive", props: ["opacity"],
    description: "Particules additives (feu, magie, néons). Sur Quest, préfère VRChat/Mobile/Particles/Additive.",
  },
  // ---- UI / Sprites ----
  {
    id: "ui-default", name: "UI/Default", group: "UI / Sprites", platform: "pc",
    preview: "unlit", props: ["opacity"],
    description: "Shader par défaut des éléments uGUI (Canvas). Pour un panneau de monde VRChat, VRChat/Mobile/Worlds/Supersampled UI est plus net.",
  },
  {
    id: "sprites-default", name: "Sprites/Default", group: "UI / Sprites", platform: "pc",
    preview: "transparent", props: ["opacity", "tiling"],
    description: "Shader par défaut des SpriteRenderers.",
  },
  // ---- Custom ShaderLab ----
  {
    id: "custom", name: "Custom ShaderLab (.shader)", group: "Custom", platform: "pc",
    preview: "custom", props: ["opacity", "emission", "tiling"],
    description: "Ton propre shader ShaderLab/HLSL, exporté en vrai fichier Assets/Shaders/*.shader référencé par le matériau. Aperçu Scene approché (couleur + émission) : le rendu réel se voit dans Unity. PC uniquement en pratique (Quest n'autorise que VRChat/Mobile).",
  },
];

export const SHADER_IDS = SHADER_CATALOG.map((s) => s.id);
export const shaderSpec = (id: string | undefined): ShaderSpec =>
  SHADER_CATALOG.find((s) => s.id === id) ?? SHADER_CATALOG[0]!;
export const shaderByName = (name: string): ShaderSpec | undefined =>
  SHADER_CATALOG.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
export const shaderByBuiltinFileId = (fileId: number): ShaderSpec | undefined =>
  SHADER_CATALOG.find((s) => s.builtinFileId === fileId);

// ---------- Réglages matériau portés par chaque GameObject mesh ----------
// color/roughness/metalness restent sur l'objet (historique, WebMCP,
// export) ; ce bloc porte le shader et ses propriétés propres, textures
// comprises, comme un .mat Unity (ADR-0039) : albédo (_MainTex/_BaseMap)
// + tiling/offset, normal map (_BumpMap), émission (_EmissionMap),
// autres slots conservés tels quels pour l'export, mode de rendu
// (_Mode/mots-clés), double face (_Cull), et provenance du .mat source
// quand le matériau vient d'un projet importé (réutilisé tel quel à
// l'export tant qu'il n'est pas édité ici).

/** Un slot texture supplémentaire d'un .mat (_MetallicGlossMap, _OcclusionMap…). */
export interface MaterialTextureSlot {
  /** Nom de propriété ShaderLab, ex. "_MetallicGlossMap". */
  property: string;
  /** « imported:tex:<guid> ». */
  textureId: string;
  textureName: string;
  tilingX: number;
  tilingY: number;
  offsetX: number;
  offsetY: number;
}

/** Une couche de terrain Unity (TerrainLayer : diffuse + tiling en mètres). */
export interface TerrainLayerSettings {
  textureId: string;
  textureName: string;
  normalTextureId: string;
  tilingX: number;
  tilingY: number;
  offsetX: number;
  offsetY: number;
  color: string;
}

export type MaterialRenderMode = "" | "opaque" | "cutout" | "fade" | "transparent";

export interface MaterialSettings {
  shaderId: string;
  opacity: number; // 0..1 (alpha de _Color)
  emissionColor: string; // #rrggbb
  emissionIntensity: number; // 0..8 (multiplicateur HDR de _EmissionColor)
  cutoff: number; // 0..1 (_Cutoff, shaders cutout)
  tilingX: number;
  tilingY: number;
  offsetX: number; // m_Offset.x du slot albédo
  offsetY: number;
  // Texture albédo ("" = aucune) : DEFAULT_GROUND_TEXTURE_ID
  // (groundTexture.ts, sol par défaut Udon/TypeScript, exportée en vrai
  // PNG Assets/Textures/) ou « imported:tex:<guid> » (texture d'un
  // projet Unity importé, fichier d'origine réinclus à l'export).
  textureId: string;
  /** Nom du fichier texture albédo importé (affichage Inspector). */
  textureName: string;
  /** Propriété albédo d'origine (_MainTex, _BaseMap…), réécrite à l'export. */
  albedoProperty: string;
  normalTextureId: string; // _BumpMap / _NormalMap, "" = aucune
  normalTextureName: string;
  normalScale: number; // _BumpScale
  emissionTextureId: string; // _EmissionMap, "" = aucune
  emissionTextureName: string;
  /** Autres slots texture du .mat source, conservés pour l'export. */
  extraTextureSlots: MaterialTextureSlot[];
  renderMode: MaterialRenderMode; // _Mode / mots-clés _ALPHATEST_ON…
  doubleSided: boolean; // _Cull = 0
  // Provenance import : GUID/nom du .mat d'origine et nom du shader
  // d'origine quand il n'est pas au catalogue. Tant que le matériau
  // n'est pas édité dans l'éditeur, l'export réinclut le .mat source
  // tel quel et le référence par son GUID (fidélité Unity complète).
  sourceMaterialGuid: string;
  sourceMaterialName: string;
  sourceShaderName: string;
  /**
   * Raison honnête si le matériau/texture n'a pas pu être résolu à
   * l'import (.mat ou sprite absent du zip) : l'aperçu montre un
   * placeholder orange nommé au lieu d'un mesh/plan blanc silencieux
   * (ADR-0044). Absent = matériau résolu ou créé dans l'éditeur.
   */
  unresolved?: string;
  /**
   * Le shader source lit les couleurs de sommets (entrée COLOR du
   * ShaderLab, ex. Nicovers06/VertexColorLit de la statue Iron Man) :
   * l'aperçu multiplie la couleur du matériau par l'attribut couleur
   * de la géométrie importée (ADR-0055). Absent = ignorées, comme
   * Unity Standard.
   */
  vertexColors?: boolean;
  // Terrain Unity importé : couches + alphamap de mélange (aperçu).
  terrainLayers?: TerrainLayerSettings[];
  terrainAlphamapTextureId?: string;
  // Shader custom : nom ShaderLab ("Custom/MonShader") + code complet.
  customShaderName: string;
  customShaderCode: string;
}

/** Un slot matériau d'un renderer (multi-matériaux, sous-meshes). */
export interface MaterialSlotSettings {
  color: string;
  roughness: number;
  metalness: number;
  settings: MaterialSettings;
}

export const CUSTOM_SHADER_TEMPLATE = `Shader "Custom/MonShader"
{
    Properties
    {
        _Color ("Color", Color) = (1,1,1,1)
        _MainTex ("Texture", 2D) = "white" {}
        _EmissionColor ("Emission", Color) = (0,0,0,1)
    }
    SubShader
    {
        Tags { "RenderType"="Opaque" }
        LOD 200
        CGPROGRAM
        #pragma surface surf Standard fullforwardshadows
        #pragma target 3.0
        sampler2D _MainTex;
        fixed4 _Color;
        fixed4 _EmissionColor;
        struct Input { float2 uv_MainTex; };
        void surf (Input IN, inout SurfaceOutputStandard o)
        {
            fixed4 c = tex2D(_MainTex, IN.uv_MainTex) * _Color;
            o.Albedo = c.rgb;
            o.Emission = _EmissionColor.rgb;
            o.Alpha = c.a;
        }
        ENDCG
    }
    FallBack "Diffuse"
}
`;

export function defaultMaterial(kind?: string): MaterialSettings {
  const m: MaterialSettings = {
    shaderId: "standard",
    opacity: 1,
    emissionColor: "#000000",
    emissionIntensity: 0,
    cutoff: 0.5,
    tilingX: 1,
    tilingY: 1,
    offsetX: 0,
    offsetY: 0,
    textureId: "",
    textureName: "",
    albedoProperty: "_MainTex",
    normalTextureId: "",
    normalTextureName: "",
    normalScale: 1,
    emissionTextureId: "",
    emissionTextureName: "",
    extraTextureSlots: [],
    renderMode: "",
    doubleSided: false,
    sourceMaterialGuid: "",
    sourceMaterialName: "",
    sourceShaderName: "",
    customShaderName: "Custom/MonShader",
    customShaderCode: CUSTOM_SHADER_TEMPLATE,
  };
  // Reprend l'ancien aperçu codé en dur par kind (projets d'avant les
  // shaders) : écrans et pads émettent, zones translucides.
  if (kind === "video" || kind === "bigVideoScreen") {
    m.emissionColor = "#1d4ed8"; m.emissionIntensity = 1;
  }
  if (kind && ["teleportPad", "teleportDestination", "launchPad", "interactButton"].includes(kind)) {
    m.emissionIntensity = 0.35; // couleur d'émission = couleur de l'objet (voir Editor3D)
  }
  if (kind && ["respawnZone", "audioZone", "placementZoneBox"].includes(kind)) {
    m.shaderId = "unlit-transparent"; m.opacity = 0.22;
  }
  if (kind && ["uiCanvas", "uiPanel", "uiScrollView"].includes(kind)) m.opacity = 0.85;
  // Preset Floor : même skin que le sol par défaut (damier Udon /
  // TypeScript, ADR-0032). Un matériau Floor explicite relu du JSON
  // n'est pas écrasé ici : seul l'ancien défaut exact est migré, à la
  // relecture de la scène (applyFloorSkinIfLegacyDefault, model.ts).
  if (kind === "floor") {
    m.textureId = DEFAULT_GROUND_TEXTURE_ID;
    m.tilingX = DEFAULT_FLOOR_TILING;
    m.tilingY = DEFAULT_FLOOR_TILING;
  }
  return m;
}

const clamp = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
const hex = (v: unknown, fallback: string): string =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : fallback;

const importedTexId = (v: unknown): string =>
  typeof v === "string" && /^imported:tex:[0-9a-f]{32}$/.test(v) ? v : "";
const shortText = (v: unknown, max = 160): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

function normalizeTextureSlot(raw: unknown): MaterialTextureSlot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<MaterialTextureSlot>;
  const property = shortText(o.property, 64);
  const textureId = importedTexId(o.textureId);
  if (!/^_[A-Za-z0-9_]+$/.test(property) || !textureId) return null;
  return {
    property,
    textureId,
    textureName: shortText(o.textureName),
    tilingX: clamp(o.tilingX, -10_000, 10_000, 1),
    tilingY: clamp(o.tilingY, -10_000, 10_000, 1),
    offsetX: clamp(o.offsetX, -10_000, 10_000, 0),
    offsetY: clamp(o.offsetY, -10_000, 10_000, 0),
  };
}

function normalizeTerrainLayer(raw: unknown): TerrainLayerSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<TerrainLayerSettings>;
  const textureId = importedTexId(o.textureId);
  if (!textureId) return null;
  return {
    textureId,
    textureName: shortText(o.textureName),
    normalTextureId: importedTexId(o.normalTextureId),
    tilingX: clamp(o.tilingX, 0.0001, 10_000, 1),
    tilingY: clamp(o.tilingY, 0.0001, 10_000, 1),
    offsetX: clamp(o.offsetX, -10_000, 10_000, 0),
    offsetY: clamp(o.offsetY, -10_000, 10_000, 0),
    color: hex(o.color, "#ffffff"),
  };
}

/** Fusion défensive : ancien projet/room sans bloc matériau = défauts du kind. */
export function normalizeMaterial(raw: unknown, kind?: string): MaterialSettings {
  const base = defaultMaterial(kind);
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Partial<MaterialSettings>;
  const terrainLayers = Array.isArray(o.terrainLayers)
    ? o.terrainLayers.map(normalizeTerrainLayer).filter(
      (l): l is TerrainLayerSettings => l !== null,
    ).slice(0, 8)
    : [];
  return {
    shaderId: SHADER_IDS.includes(o.shaderId ?? "") ? (o.shaderId as string) : base.shaderId,
    opacity: clamp(o.opacity, 0, 1, base.opacity),
    emissionColor: hex(o.emissionColor, base.emissionColor),
    emissionIntensity: clamp(o.emissionIntensity, 0, 8, base.emissionIntensity),
    cutoff: clamp(o.cutoff, 0, 1, base.cutoff),
    // Tiling/offset Unity : le terrain et les atlas dépassent largement
    // 100 (taille terrain / tileSize) — bornes larges, jamais tronquées.
    tilingX: clamp(o.tilingX, -10_000, 10_000, base.tilingX),
    tilingY: clamp(o.tilingY, -10_000, 10_000, base.tilingY),
    offsetX: clamp(o.offsetX, -10_000, 10_000, 0),
    offsetY: clamp(o.offsetY, -10_000, 10_000, 0),
    // Ancien projet/room sans textureId : aucune texture (le sol
    // existant de l'utilisateur n'est jamais modifié en douce ; seule
    // exception : un Floor resté exactement à l'ancien preset, migré
    // à la relecture de la scène — ADR-0032).
    // Texture importée d'un projet Unity : « imported:tex:<guid> »,
    // octets dans IndexedDB (importedAssetStore.ts), référence GUID à l'export.
    textureId: o.textureId === DEFAULT_GROUND_TEXTURE_ID
      ? o.textureId : importedTexId(o.textureId),
    textureName: shortText(o.textureName),
    albedoProperty: /^_[A-Za-z0-9_]+$/.test(o.albedoProperty ?? "")
      ? (o.albedoProperty as string) : "_MainTex",
    normalTextureId: importedTexId(o.normalTextureId),
    normalTextureName: shortText(o.normalTextureName),
    normalScale: clamp(o.normalScale, -4, 4, 1),
    emissionTextureId: importedTexId(o.emissionTextureId),
    emissionTextureName: shortText(o.emissionTextureName),
    extraTextureSlots: Array.isArray(o.extraTextureSlots)
      ? o.extraTextureSlots.map(normalizeTextureSlot).filter(
        (s): s is MaterialTextureSlot => s !== null,
      ).slice(0, 16)
      : [],
    renderMode: o.renderMode === "opaque" || o.renderMode === "cutout"
      || o.renderMode === "fade" || o.renderMode === "transparent"
      ? o.renderMode : "",
    doubleSided: o.doubleSided === true,
    sourceMaterialGuid: typeof o.sourceMaterialGuid === "string"
      && /^[0-9a-f]{32}$/.test(o.sourceMaterialGuid) ? o.sourceMaterialGuid : "",
    sourceMaterialName: shortText(o.sourceMaterialName),
    sourceShaderName: shortText(o.sourceShaderName),
    ...(typeof o.unresolved === "string" && o.unresolved.trim()
      ? { unresolved: o.unresolved.trim().slice(0, 240) } : {}),
    ...(o.vertexColors === true ? { vertexColors: true } : {}),
    ...(terrainLayers.length ? { terrainLayers } : {}),
    ...(importedTexId(o.terrainAlphamapTextureId)
      ? { terrainAlphamapTextureId: importedTexId(o.terrainAlphamapTextureId) }
      : {}),
    customShaderName: typeof o.customShaderName === "string" && o.customShaderName.trim()
      ? o.customShaderName.trim().slice(0, 80) : base.customShaderName,
    customShaderCode: typeof o.customShaderCode === "string" && o.customShaderCode.trim()
      ? o.customShaderCode.slice(0, 60_000) : base.customShaderCode,
  };
}

/** Fusion défensive d'un slot multi-matériau relu (JSON/room). */
export function normalizeMaterialSlot(
  raw: unknown, kind?: string,
): MaterialSlotSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<MaterialSlotSettings>;
  return {
    color: hex(o.color, "#ffffff"),
    roughness: clamp(o.roughness, 0, 1, 0.5),
    metalness: clamp(o.metalness, 0, 1, 0),
    settings: normalizeMaterial(o.settings, kind),
  };
}

/** Tous les GUID de textures/matériau source référencés par un matériau. */
export function materialSourceGuids(m: MaterialSettings): string[] {
  const guids: string[] = [];
  const addTex = (id: string) => {
    if (id.startsWith("imported:tex:")) guids.push(id.slice("imported:tex:".length));
  };
  addTex(m.textureId);
  addTex(m.normalTextureId);
  addTex(m.emissionTextureId);
  for (const slot of m.extraTextureSlots) addTex(slot.textureId);
  for (const layer of m.terrainLayers ?? []) {
    addTex(layer.textureId);
    addTex(layer.normalTextureId);
  }
  addTex(m.terrainAlphamapTextureId ?? "");
  if (m.sourceMaterialGuid) guids.push(m.sourceMaterialGuid);
  return guids;
}

/** Nom de fichier .shader exporté pour un shader custom. */
export function customShaderFileName(material: MaterialSettings): string {
  const leaf = material.customShaderName.split("/").pop() ?? "MonShader";
  const safe = leaf.replace(/[^A-Za-z0-9_-]+/g, "") || "MonShader";
  return `${safe}.shader`;
}

/** Contrôles ShaderLab de base (pas un compilateur : Unity tranchera). */
export function validateCustomShader(material: MaterialSettings): string[] {
  const issues: string[] = [];
  const code = material.customShaderCode;
  const declared = /Shader\s+"([^"]+)"/.exec(code)?.[1];
  if (!declared) issues.push("Le code ne déclare pas de Shader \"Nom\" en première ligne.");
  else if (declared !== material.customShaderName) {
    issues.push(`Le code déclare Shader "${declared}" mais le nom réglé est « ${material.customShaderName} » : aligne les deux.`);
  }
  if (!/\bSubShader\b/.test(code)) issues.push("Aucun bloc SubShader : Unity refusera le shader.");
  if (!/\bProperties\b/.test(code)) issues.push("Aucun bloc Properties : _Color/_MainTex ne seront pas réglables dans Unity.");
  const opens = (code.match(/\{/g) ?? []).length;
  const closes = (code.match(/\}/g) ?? []).length;
  if (opens !== closes) issues.push(`Accolades déséquilibrées (${opens} ouvrantes, ${closes} fermantes).`);
  return issues;
}

// ---------- Shaders custom du PROJET (Assets/Shaders/*.shader) ----------
// En plus du code embarqué dans chaque matériau custom (historique,
// Inspector), un shader custom peut exister comme asset du projet,
// créé/édité dans le clone VS Code (Assets/Shaders/<Nom>.shader) puis
// synchronisé ici (vscodeSync.ts) : il vit dans SceneData.customShaders,
// voyage avec le projet solo comme avec celui d'une room (meta P2P,
// snapshot serveur), s'applique à un objet depuis l'Inspector
// (Mesh Renderer > Shader custom du projet) et part à l'export en vrai
// fichier .shader + .meta, même si aucun objet ne l'utilise encore.
// Un objet qui l'utilise garde sa copie embarquée (customShaderName/Code)
// : renommer/éditer l'asset met à jour les objets qui le référencent par
// nom ; supprimer l'asset laisse les matériaux intacts (leur copie
// embarquée continue d'être exportée).
export interface CustomShaderAsset {
  id: string;
  /** Nom ShaderLab complet, ex. "Custom/MonShader" (Shader "…" du code). */
  name: string;
  /** Code ShaderLab/HLSL complet du fichier .shader. */
  code: string;
}

/** Template ShaderLab pour un nom donné (clone VS Code, Inspector). */
export function customShaderTemplate(name: string): string {
  const safe = name.trim() || "Custom/MonShader";
  return CUSTOM_SHADER_TEMPLATE.replace('Shader "Custom/MonShader"', `Shader "${safe}"`);
}

/** Feuille de fichier d'un nom ShaderLab : "Custom/MonShader" -> "MonShader". */
export function customShaderLeaf(name: string): string {
  const leaf = name.split("/").pop() ?? "";
  return leaf.replace(/[^A-Za-z0-9_-]+/g, "") || "MonShader";
}

/** Nom de fichier .shader d'un asset du projet. */
export function customShaderAssetFileName(asset: Pick<CustomShaderAsset, "name">): string {
  return `${customShaderLeaf(asset.name)}.shader`;
}

/** Nom ShaderLab déduit d'un nom de fichier .shader créé dans le clone. */
export function customShaderNameForFile(stem: string): string {
  return `Custom/${customShaderLeaf(stem)}`;
}

/** Fusion défensive d'un asset relu (JSON, room, zip, session VS Code). */
export function normalizeCustomShaderAsset(raw: unknown): CustomShaderAsset | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<CustomShaderAsset>;
  const code = typeof o.code === "string" ? o.code.slice(0, 60_000) : "";
  const declared = /Shader\s+"([^"]+)"/.exec(code)?.[1]?.trim();
  const name = (typeof o.name === "string" && o.name.trim() ? o.name.trim() : declared ?? "")
    .slice(0, 80);
  if (!name) return null;
  return {
    id: typeof o.id === "string" && o.id.trim() ? o.id.slice(0, 128) : `shader:${name}`,
    name,
    code: code.trim() ? code : customShaderTemplate(name),
  };
}

/** Liste d'assets relue : dédupliquée par nom ShaderLab (premier gagne). */
export function normalizeCustomShaders(raw: unknown): CustomShaderAsset[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomShaderAsset[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const asset = normalizeCustomShaderAsset(item);
    if (!asset || seen.has(asset.name)) continue;
    seen.add(asset.name);
    out.push(asset);
  }
  return out;
}

/** Contrôles ShaderLab de base pour un asset du projet. */
export function validateCustomShaderAsset(asset: CustomShaderAsset): string[] {
  return validateCustomShader({
    ...defaultMaterial(),
    shaderId: "custom",
    customShaderName: asset.name,
    customShaderCode: asset.code,
  });
}
