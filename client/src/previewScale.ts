// Échelles d'aperçu bornées en unités MONDE (ADR-0047).
//
// Capture vallée v46 : « T'as tout pété... c'est des textes en blanc »
// — la scène noyée sous d'immenses plans blancs texturés et des
// filaires oranges géants. Cause : les aides d'aperçu (étiquette de
// placeholder, compensation de taille minimale) étaient dimensionnées
// en unités LOCALES de l'objet, puis multipliées par l'échelle de
// l'objet et de ses ancêtres. Un nœud glTF « pied des montagnes » à
// échelle 67,5 portait une étiquette de 2,4 unités locales = 162 m de
// texte blanc flottant ; la compensation ×200 d'un placeholder sous
// un ancêtre à grande échelle explosait pareil. Ces helpers calculent
// tout en monde : l'étiquette fait au plus 3 m, le placeholder au
// moins 0,3 m, quelle que soit l'échelle locale/ancêtre.

export type ScaleTuple = [number, number, number];

const axis = (v: number): number =>
  Number.isFinite(v) && v !== 0 ? Math.abs(v) : 1;

/** Échelle monde (produit des échelles locales, ancêtres compris). */
export function worldScaleOf(
  object: { scale: ScaleTuple; parentId: string | null },
  byId: ReadonlyMap<string, { scale: ScaleTuple; parentId: string | null }>,
): ScaleTuple {
  const out: ScaleTuple = [1, 1, 1];
  const seen = new Set<string>();
  let current: { scale: ScaleTuple; parentId: string | null } | undefined = object;
  while (current) {
    out[0] *= axis(current.scale[0]);
    out[1] *= axis(current.scale[1]);
    out[2] *= axis(current.scale[2]);
    if (!current.parentId || seen.has(current.parentId)) break;
    seen.add(current.parentId);
    current = byId.get(current.parentId);
  }
  return out;
}

/**
 * Étiquette de placeholder : largeur MONDE bornée [0,8 ; 3] m,
 * convertie en échelle locale du sprite (contre-échelle) et décalage
 * Y local pour rester juste au-dessus des bounds monde. Sans la
 * contre-échelle, un objet à échelle 67,5 affichait un texte de
 * 162 m (capture v46).
 */
export function placeholderLabelTransform(
  boundsLocalSize: ScaleTuple,
  boundsCenterLocalY: number,
  worldScale: ScaleTuple,
): { scale: [number, number]; yLocal: number; worldWidth: number } {
  const worldBoundsXZ = Math.max(
    boundsLocalSize[0] * axis(worldScale[0]),
    boundsLocalSize[2] * axis(worldScale[2]),
  );
  const worldWidth = Math.min(3, Math.max(0.8, worldBoundsXZ * 1.2));
  const worldHeight = worldWidth / 4;
  const boundsWorldHeight = boundsLocalSize[1] * axis(worldScale[1]);
  return {
    worldWidth,
    scale: [
      worldWidth / axis(worldScale[0]),
      worldHeight / axis(worldScale[1]),
    ],
    // Centre local + demi-hauteur monde + marge, ramenés en local.
    yLocal: boundsCenterLocalY
      + (boundsWorldHeight / 2 + worldHeight / 2 + 0.05) / axis(worldScale[1]),
  };
}

/**
 * Compensation de taille minimale d'un placeholder : facteur local
 * pour atteindre 0,3 m MONDE par axe, jamais plus (un placeholder
 * déjà grand en monde garde le facteur 1, même si son échelle locale
 * est minuscule sous un ancêtre immense).
 */
export function placeholderMinCompensation(
  boundsLocalSize: ScaleTuple,
  worldScale: ScaleTuple,
): ScaleTuple {
  const factor = (size: number, scale: number): number => {
    const world = Math.abs(size) * axis(scale);
    if (world >= 0.3) return 1;
    return Math.min(200, Math.max(1, 0.3 / Math.max(world, 1e-6)));
  };
  return [
    factor(boundsLocalSize[0], worldScale[0]),
    factor(boundsLocalSize[1], worldScale[1]),
    factor(boundsLocalSize[2], worldScale[2]),
  ];
}

/**
 * Fond d'aperçu d'un objet RectTransform importé : un Canvas et un
 * texte pur (TMP/UI Text sans Image) ne rendent AUCUN fond dans
 * Unity — seul le texte s'affiche. Leur donner le plan de base du
 * kind (gris clair par défaut) créait d'immenses rectangles blancs
 * derrière chaque texte (capture v46). Un bouton garde son fond
 * (Image de fond Unity), une Image garde le sien.
 */
export function rectObjectHasBackground(
  kind: string,
  hasRect: boolean,
  hasText: boolean,
  hasImage: boolean,
): boolean {
  if (!hasRect) return true;
  if (kind === "uiCanvas") return hasImage;
  if ((kind === "uiText" || kind === "textPanel") && hasText) return hasImage;
  return true;
}
