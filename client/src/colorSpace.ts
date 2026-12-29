// Conversions d'espace colorimétrique Unity <-> éditeur (ADR-0056,
// corrige l'ADR-0054).
//
// Une propriété couleur de matériau Unity (_Color, _BaseColor,
// _EmissionColor…) est FOURNIE en sRGB, même dans un projet en
// espace Linear : « When using Linear color space, all material
// color properties are supplied as sRGB colors, but are converted
// into linear values when passed into shaders » (doc Unity,
// ShaderLab properties in programs). Le YAML d'un .mat porte donc
// la couleur sRGB telle qu'affichée dans l'Inspector/le color
// picker, et Unity la linéarise au moment de l'envoyer au shader.
//
// L'ADR-0054 avait lu ces valeurs comme du linéaire et les avait
// converties linéaire -> sRGB à l'import : double éclaircissement.
// BoutonPancarte {r: 0.22, g: 0.33, b: 0.27} devenait #819b8e
// (sauge pâle) au lieu du vert foncé #385445 vu dans VRChat
// (échantillon capture Nicolas ~#51634b éclairé) ; BoisPancarte
// {0.4, 0.26, 0.18} devenait #aa8b76 (tan) au lieu du brun bois
// #66422e ; CheminApproche {0.55, 0.4, 0.26} #c4aa8b au lieu du
// sable/brun #8c6642 ; dallages quasi blancs #d3cac0 au lieu du
// granite #a69687. Confirmation croisée sur tout le zip vallée :
// les valeurs brutes sont les couleurs voulues (FanionCarmin
// #c20e0b, EauRiviere #297a8c, PancarteGolf #24382e, anneau doré
// One Piece #cca361), les converties sont délavées.
//
// L'éditeur stocke/affiche ses couleurs en hex sRGB (input color
// de l'Inspector, Three.js qui linéarise lui-même via
// ColorManagement) : l'import .mat est donc l'identité (canal
// [0..1] -> octet), et l'export d'un .mat régénéré réécrit les
// canaux sRGB tels quels (aller-retour exact : réexporter le
// bouton réécrit {0.22, 0.33, 0.27}).
//
// Couleurs de sommets : Unity ne les convertit PAS (le shader
// reçoit l'attribut brut ; un shader qui les veut en linéaire
// doit appeler GammaToLinearSpace lui-même). Le
// VertexColorLit de la vallée lit COLOR tel quel : l'aperçu
// passe donc l'attribut FBX/glTF/mesh Unity sans conversion,
// comme Unity (ADR-0055/0056).

/** Canal linéaire [0..1] -> canal sRGB [0..1] (courbe sRGB exacte). */
export function linearChannelToSrgb(v: number): number {
  const c = Math.max(0, v);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** Canal sRGB [0..1] -> canal linéaire [0..1] (inverse exact). */
export function srgbChannelToLinear(v: number): number {
  const c = Math.max(0, Math.min(1, v));
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const hexChan = (v: number): string =>
  Math.max(0, Math.min(255, Math.round(v * 255)))
    .toString(16).padStart(2, "0");

/**
 * Couleur de matériau Unity (sRGB, telle que sérialisée dans le
 * .mat) -> hex sRGB de l'éditeur. Identité : Unity linéarise
 * pour le shader, Three.js linéarise pour le rendu.
 */
export function unityMaterialRgbToSrgbHex(
  r: number, g: number, b: number,
): string {
  return `#${hexChan(r)}${hexChan(g)}${hexChan(b)}`;
}

/** Hex sRGB de l'éditeur -> couleur de matériau Unity (sRGB). */
export function srgbHexToUnityMaterialRgb(
  hex: string,
): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return [1, 1, 1];
  const v = parseInt(m[1], 16);
  return [
    ((v >> 16) & 255) / 255,
    ((v >> 8) & 255) / 255,
    (v & 255) / 255,
  ];
}
