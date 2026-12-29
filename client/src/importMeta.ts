// Version de l'application + version de l'importeur zip (ADR-0045).
//
// Contexte : « ça a rien changé » après un correctif d'import déployé.
// Trois causes possibles, toutes traitées ici et dans App.tsx/pwa.ts :
// 1. le projet solo déjà importé (IndexedDB) se rouvre tel quel : ses
//    transforms/textures sont figés au moment de l'import, un correctif
//    d'importeur ne s'applique qu'en réimportant le zip ;
// 2. un service worker / cache navigateur sert l'ancien bundle ;
// 3. le correctif est inefficace sur le vrai zip.
// Pour rendre 1 visible : chaque projet importé est estampillé avec la
// version d'importeur qui l'a produit (SceneData.importMeta, voyage
// avec la scène solo/room/export). À l'ouverture d'un projet importé
// par une version plus ancienne, l'éditeur affiche un bandeau clair
// « l'import a été amélioré, réimporte ton zip » + bouton de réimport
// (zip source conservé en IndexedDB quand possible : réimport en un
// clic, sourceZipStore.ts). Pour 2 : version visible (Help, barre de
// statut, Console au démarrage) + bandeau de mise à jour qui purge les
// caches (pwa.ts). Pour 3 : le rapport d'import et la Console portent
// les versions, pour comparer chiffres à l'appui.
//
// Règle de maintenance : tout correctif qui change le RÉSULTAT d'un
// import zip (placement, textures, encodage, placeholders…) incrémente
// IMPORTER_VERSION dans le même changement, sinon les projets déjà
// importés ne proposeront jamais le réimport. APP_VERSION suit les
// livraisons visibles de l'éditeur.

/** Version visible de l'éditeur (Help / À propos, statut, Console). */
export const APP_VERSION = "2026.12.29.6";

/**
 * Version de l'importeur de projet zip. 56 = ADR-0057 (round-trip
 * exact : les slots matériau sont rafraîchis depuis les .mat du zip
 * au lieu des couleurs figées dans la scène JSON d'un export ancien
 * — réimporter notre export, bandeau compris quand le zip conservé
 * est cet export, rendait albédos délavés/blancs pour toujours,
 * « visuellement rien n'a changé » v55 ; clé de reconstruction
 * matériau Editor3D incluant les valeurs de slot, réimport même
 * session/mêmes id sans ancien matériau Three.js) ; 55 = ADR-0056 (couleurs
 * matériau .mat relues en sRGB tel que Unity les fournit —
 * l'ADR-0054 les convertissait linéaire -> sRGB et délavait
 * boutons #819b8e/supports #aa8b76/chemin #c4aa8b/cercles
 * #d3cac0 de la vallée au lieu de #385445/#66422e/#8c6642/
 * #a69687 ; export .mat régénéré en sRGB, aller-retour exact ;
 * aperçu Neutral + environnement réduit façon Unity/VRChat) ;
 * 54 = ADR-0055 (clones de texture alimentés après décodage,
 * overrides matériau de modèle appariés par nom, couleurs de
 * sommets FBX/glTF/mesh Unity, logo Marvel/ProTV/socles) ;
 * 53 = ADR-0054 (meshes embarqués
 * !u!43 dans la scène/prefab décodés — chemins/anneaux sculptés
 * de la vallée au lieu d'un cube unité à l'origine, overrides
 * m_Mesh d'instance vers un mesh embarqué appliqués, réémission
 * Assets/Meshes/*.asset à l'export, mesh .asset moderne décodé) ;
 * 52 = ADR-0053 (échelle de
 * police TextMeshPro 3D hors Canvas : m_isOrthographic relu,
 * fontSize × 0,1 comme TMP au lieu de 10× trop grand sur les
 * libellés de boutons, px/unité sans plancher sur petit rect,
 * matériau de police TMP jamais unresolved) ; 51 = ADR-0052 (supports
 * FBX sans matériau connecté invisibles — collision pont/escalier
 * de la vallée rendues blanches opaques en v50 —, blend
 * _SrcBlend/_DstBlend et Tags/Blend du shader custom relus,
 * _Surface URP distingué de _Mode, mots-clés valides seulement) ;
 * 50 = ADR-0051 (invisibles
 * et texture bois : MeshFilter sans renderer / None / slot
 * matériau vide, alpha Image/Sprite/texte/CanvasGroup, mots-clés
 * m_ShaderKeywords ancien format + file de rendu + _Alpha,
 * _BaseColor avec _BaseMap, albédo ShaderGraph/noms élargis,
 * texture albédo non résolue = placeholder orange nommé au lieu
 * du blanc, nœud FBX caché Visibility 0 / glTF KHR_node_visibility
 * inactif, texture FBX baseColor + matériau connecté à la
 * géométrie) ; 49 = ADR-0050 (conversion
 * FBX/OBJ en miroir de l'axe coordonnée comme l'import Unity —
 * haut/avant préservés — au lieu du miroir Z qui tournait le modèle
 * de 180° sous sa racine d'instance, et ordre d'Euler FBX composé
 * dans le bon sens : bancs à plat au sol, pancartes/portails
 * orientés, texte lisible à l'endroit, UIs Canvas alignées sur le
 * modèle ; le modèle de la vallée est un FBX, pas un glTF) ; 48 =
 * ADR-0048 (caches
 * géométrie/texture Three.js invalidés par révision d'asset : un
 * réimport dans la même session ne rend plus l'ancienne géométrie —
 * miroir précédent — sous les nouveaux transforms de nœuds, ce qui
 * décalait bancs/pancartes alors que le diagnostic positions monde
 * était juste ; diagnostic enrichi des bounds monde de la géométrie
 * rendue + versions en en-tête) ; 47 = ADR-0047 (aides d'aperçu
 * bornées en monde, Canvas/texte pur sans fond blanc, matériau
 * built-in et sous-assets matériau de modèle résolus) ; 46 =
 * ADR-0046 (conversion glTF/GLB en miroir X façon glTFast) ; 45 =
 * ADR-0044 + estampillage/réimport ADR-0045. Les projets importés
 * avant l'estampillage n'ont pas de tampon : ils sont détectés comme
 * importés anciens via leurs meshes/matériaux importés (voir
 * sceneImportStatus).
 */
export const IMPORTER_VERSION = 56;

export const APP_VERSION_LABEL = `Éditeur v${APP_VERSION} · importeur zip v${IMPORTER_VERSION}`;

/** Tampon posé sur chaque scène produite par l'import zip. */
export interface SceneImportMeta {
  /** Version d'importeur qui a produit cette scène. */
  importerVersion: number;
  /** Nom du fichier zip d'origine. */
  fileName: string;
  /** Scène choisie dans le zip (ex. Assets/Scenes/Main.unity). */
  scenePath: string;
  /** Horodatage de l'import (ms). */
  importedAt: number;
}

/** Forme structurelle minimale pour juger une scène (évite un cycle model.ts). */
export interface ImportStatusSceneLike {
  name: string;
  importMeta?: SceneImportMeta;
  objects: readonly {
    meshAsset?: unknown;
    material?: { unresolved?: string } | null;
    materials?: readonly ({ settings?: { unresolved?: string } | null } | null | undefined)[] | null;
  }[];
}

export type SceneImportStatus =
  | { kind: "not-imported" }
  | { kind: "current"; meta: SceneImportMeta }
  | { kind: "outdated"; meta: SceneImportMeta | null; importerVersion: number };

/**
 * État d'import d'une scène par rapport à l'importeur courant :
 * - tampon présent et à jour : rien à proposer ;
 * - tampon plus ancien : réimport proposé ;
 * - pas de tampon mais traces d'import (mesh importé d'un projet
 *   Unity, matériau/slot non résolu d'un zip) : projet importé avant
 *   l'estampillage (ADR-0045), donc forcément par un importeur plus
 *   ancien que le courant dès que celui-ci avance — réimport proposé ;
 * - sinon : projet créé dans l'éditeur, aucun bandeau.
 */
export function sceneImportStatus(
  scene: ImportStatusSceneLike,
  currentImporterVersion: number = IMPORTER_VERSION,
): SceneImportStatus {
  const meta = scene.importMeta;
  if (meta && typeof meta.importerVersion === "number") {
    return meta.importerVersion >= currentImporterVersion
      ? { kind: "current", meta }
      : { kind: "outdated", meta, importerVersion: meta.importerVersion };
  }
  const looksImported = scene.objects.some((o) => Boolean(o.meshAsset)
    || Boolean(o.material?.unresolved)
    || (o.materials ?? []).some((slot) => Boolean(slot?.settings?.unresolved)));
  return looksImported
    ? { kind: "outdated", meta: null, importerVersion: 0 }
    : { kind: "not-imported" };
}

/** Texte du bandeau de réimport (même aide UI / Console / WebMCP). */
export function outdatedImportMessage(
  sceneName: string,
  status: Extract<SceneImportStatus, { kind: "outdated" }>,
  hasStoredZip: boolean,
): string {
  const from = status.importerVersion > 0
    ? `importé avec l'importeur v${status.importerVersion}`
    : "importé avant l'estampillage des versions d'importeur";
  const action = hasStoredZip
    ? "Ton zip source est conservé dans ce navigateur : réimporte-le en un clic pour appliquer les correctifs (placement, textures, encodage). Attention : le réimport remplace le projet courant, les modifications faites depuis l'import seront perdues."
    : "Réimporte ton zip (File > Open Project…, Ctrl+O, ou glisser-déposer sur la vue Scene) pour appliquer les correctifs (placement, textures, encodage). Attention : le réimport remplace le projet courant, les modifications faites depuis l'import seront perdues.";
  return `L'import a été amélioré (importeur v${IMPORTER_VERSION}) : « ${sceneName} » a été ${from}, `
    + `donc ses objets gardent l'ancien placement tant que le zip n'est pas réimporté — rouvrir le projet ne réapplique pas les correctifs d'import. ${action}`;
}

/**
 * Clé de fermeture du bandeau : par projet + version d'importeur
 * courant, pour ne pas harceler, mais réafficher quand l'importeur
 * avance encore.
 */
export function outdatedImportDismissKey(
  sceneName: string,
  currentImporterVersion: number = IMPORTER_VERSION,
): string {
  return `unity-vrc-reimport-dismissed:${currentImporterVersion}:${sceneName}`;
}

export function readOutdatedImportDismissed(
  storage: Pick<Storage, "getItem"> | null,
  sceneName: string,
  currentImporterVersion: number = IMPORTER_VERSION,
): boolean {
  try {
    return storage?.getItem(outdatedImportDismissKey(sceneName, currentImporterVersion)) === "1";
  } catch {
    return false;
  }
}

export function writeOutdatedImportDismissed(
  storage: Pick<Storage, "setItem"> | null,
  sceneName: string,
  currentImporterVersion: number = IMPORTER_VERSION,
): void {
  try {
    storage?.setItem(outdatedImportDismissKey(sceneName, currentImporterVersion), "1");
  } catch { /* stockage bloqué : fermeture en session seulement */ }
}

/** Relit défensivement un tampon importMeta (JSON ancien/corrompu). */
export function normalizeSceneImportMeta(value: unknown): SceneImportMeta | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Partial<SceneImportMeta>;
  if (typeof record.importerVersion !== "number"
    || !Number.isFinite(record.importerVersion) || record.importerVersion < 0) return undefined;
  return {
    importerVersion: Math.floor(record.importerVersion),
    fileName: typeof record.fileName === "string" ? record.fileName : "",
    scenePath: typeof record.scenePath === "string" ? record.scenePath : "",
    importedAt: typeof record.importedAt === "number" && Number.isFinite(record.importedAt)
      ? record.importedAt : 0,
  };
}
