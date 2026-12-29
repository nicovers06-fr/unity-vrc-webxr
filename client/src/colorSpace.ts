// Conversions d'espace colorimétrique Unity <-> éditeur (ADR-0054).
//
// Un projet Unity/VRChat est en espace Linear (ProjectSettings
// m_ActiveColorSpace: 1, requis par VRChat) : les couleurs de
// matériau sérialisées dans un .mat (_Color, _BaseColor,
// _EmissionColor) sont des valeurs LINÉAIRES. Le bouton
// BoutonPancarte de la vallée vaut _Color {r: 0.22, g: 0.33,
// b: 0.27} : affiché par Unity/VRChat en vert foncé, mais lu tel
// quel comme hex sRGB (#385445) puis re-linéarisé par Three.js,
// il rendait quasi noir dans l'aperçu (« il manque la texture de
// couleur des boutons »). L'éditeur stocke/affiche ses couleurs en
// hex sRGB (input color de l'Inspector, Three.js) : on convertit
// linéaire -> sRGB à l'import .mat et sRGB -> linéaire à l'export
// d'un .mat régénéré, comme le color picker d'Unity.
//
// Portée volontairement limitée aux couleurs de MATÉRIAU : les
// m_Color d'Image/Text/TMP/Sprite/Light sérialisés correspondent
// déjà à l'affichage constaté (fond de panneau « Mes profils »
// {r: 0.09, g: 0.15, b: 0.12} = vert très foncé dans VRChat comme
// dans l'éditeur) et ne sont pas convertis.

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

/** Couleur matériau Unity (linéaire) -> hex sRGB de l'éditeur. */
export function linearRgbToSrgbHex(
  r: number, g: number, b: number,
): string {
  return `#${hexChan(linearChannelToSrgb(r))}`
    + `${hexChan(linearChannelToSrgb(g))}`
    + `${hexChan(linearChannelToSrgb(b))}`;
}

/** Hex sRGB de l'éditeur -> couleur matériau Unity (linéaire). */
export function srgbHexToLinearRgb(
  hex: string,
): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return [1, 1, 1];
  const v = parseInt(m[1], 16);
  return [
    srgbChannelToLinear(((v >> 16) & 255) / 255),
    srgbChannelToLinear(((v >> 8) & 255) / 255),
    srgbChannelToLinear((v & 255) / 255),
  ];
}
