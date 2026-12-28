// Texture du sol par défaut (modèle « Map VRChat », defaultScene) et
// du preset Floor du catalogue (makeObject("floor"), ADR-0032) :
// damier gris foncé carrelé façon sol de la scène par défaut VRChat
// (référence fournie par Nicolas : capture Unity du VRCDefaultWorldScene,
// sol gris ~#606063 à grille fine et logo « udon » en filigrane répété),
// mais en alternant un carreau sur deux le logo Udon et le logo
// TypeScript (carré bleu « TS »).
//
// Générée procéduralement en code pur (aucun binaire dans le repo,
// aucun canvas requis) : le même raster sert à l'aperçu Scene
// (Editor3D, CanvasTexture depuis les pixels) et à l'export Unity
// (vrai PNG Assets/Textures/UdonTypeScriptGround.png + .meta,
// référencé par le _MainTex du matériau du sol). Les logos sont des
// tracés vectoriels (segments + arcs échantillonnés) rendus par champ
// de distance signé : nets à toute taille, sans police ni image source.
//
// La texture est en valeurs claires : elle est multipliée par la
// couleur du matériau (DEFAULT_GROUND_COLOR, gris foncé de la
// référence) dans l'éditeur comme dans Unity (_Color × _MainTex),
// donc régler Color dans l'Inspector teinte le sol sans perdre le motif.

export const DEFAULT_GROUND_TEXTURE_ID = "udon-typescript-checker";
export const DEFAULT_GROUND_TEXTURE_FILE = "UdonTypeScriptGround.png";
export const DEFAULT_GROUND_TEXTURE_LABEL = "Sol Udon / TypeScript (damier)";
// Gris du sol de la capture de référence (échantillonné ~#5f5e60-#646367
// éclairé ; l'albédo est un peu plus sombre, l'éclairage Scene/Unity
// le remonte vers la référence).
export const DEFAULT_GROUND_COLOR = "#4e4e52";
export const DEFAULT_GROUND_TILING = 5; // texture 2×2 carreaux -> carreau de 2 m sur le plane 20×20 m
// Preset Floor : même skin, plane 10×10 m à l'échelle 1 -> tiling 2,5
// pour garder le même carreau de 2 m que le Ground du modèle.
export const DEFAULT_FLOOR_TILING = 2.5;

type Rgb = [number, number, number];
type Pt = [number, number];
type Seg = [Pt, Pt];

const hexRgb = (hex: string): Rgb => [
  parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16),
];

// --- Tracés des logos (coordonnées normalisées, y vers le bas) ---

// Arc échantillonné en segments (angles en degrés, 0 = droite, sens horaire).
function arc(cx: number, cy: number, r: number, fromDeg: number, toDeg: number, steps = 14): Seg[] {
  const segs: Seg[] = [];
  let prev: Pt = [cx + r * Math.cos((fromDeg * Math.PI) / 180), cy + r * Math.sin((fromDeg * Math.PI) / 180)];
  for (let i = 1; i <= steps; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / steps) * Math.PI) / 180;
    const next: Pt = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    segs.push([prev, next]);
    prev = next;
  }
  return segs;
}
const line = (x1: number, y1: number, x2: number, y2: number): Seg[] => [[[x1, y1], [x2, y2]]];
const shift = (segs: Seg[], dx: number, dy: number): Seg[] =>
  segs.map(([[x1, y1], [x2, y2]]) => [[x1 + dx, y1 + dy], [x2 + dx, y2 + dy]] as Seg);

// Lettres minuscules « udon » : hauteur x = 1 (y 0..1), hampe du d à y=-0.38.
function glyphU(): Seg[] {
  return [
    ...line(0.08, 0, 0.08, 0.62),
    ...arc(0.38, 0.62, 0.3, 180, 0),
    ...line(0.68, 0.62, 0.68, 0),
    ...line(0.68, 0.82, 0.68, 1),
  ];
}
function glyphD(): Seg[] {
  return [
    ...arc(0.36, 0.5, 0.34, 0, 360, 22),
    ...line(0.7, -0.38, 0.7, 1),
  ];
}
function glyphO(): Seg[] {
  return arc(0.38, 0.5, 0.36, 0, 360, 22);
}
function glyphN(): Seg[] {
  return [
    ...line(0.08, 1, 0.08, 0),
    ...arc(0.38, 0.32, 0.3, 180, 360),
    ...line(0.68, 0.32, 0.68, 1),
  ];
}
/** Segments du mot « udon », boîte englobante ~3.42 × 1.38 (hampe incluse). */
export function udonWordmarkSegments(): Seg[] {
  const step = 0.9;
  return [
    ...glyphU(),
    ...shift(glyphD(), step, 0),
    ...shift(glyphO(), step * 2, 0),
    ...shift(glyphN(), step * 3, 0),
  ];
}
export const UDON_WORDMARK_BOX = { width: 3.42, top: -0.38, height: 1.38 };

// « TS » du logo TypeScript (boîte 1.7 × 1).
function glyphT(): Seg[] {
  return [...line(0, 0, 0.72, 0), ...line(0.36, 0, 0.36, 1)];
}
function glyphS(): Seg[] {
  return [
    ...arc(0.36, 0.27, 0.27, -55, -270, 16),
    ...arc(0.36, 0.73, 0.27, -90, 125, 16),
  ];
}
export function tsLettersSegments(): Seg[] {
  return [...glyphT(), ...shift(glyphS(), 0.92, 0)];
}
export const TS_LETTERS_BOX = { width: 1.64, height: 1 };

// --- Raster ---

function distToSeg(px: number, py: number, [[x1, y1], [x2, y2]]: Seg): number {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - x1) * dx + (py - y1) * dy) / len2));
  const ex = px - (x1 + t * dx), ey = py - (y1 + t * dy);
  return Math.hypot(ex, ey);
}

/**
 * Pixels RGBA de la texture (size × size, 2×2 carreaux alternés
 * Udon / TypeScript). Valeurs claires multipliées par la couleur du
 * matériau (voir en-tête).
 */
export function renderDefaultGroundPixels(size = 512): Uint8ClampedArray {
  const px = new Uint8ClampedArray(size * size * 4);
  const tile = size / 2;
  const baseA = hexRgb("#f0f0f0"); // carreau Udon
  const baseB = hexRgb("#e2e2e4"); // carreau TypeScript (damier subtil)
  const subGrid = hexRgb("#b4b4b8");
  const groove = hexRgb("#7e7e84");
  const highlight = hexRgb("#ffffff");
  const udonInk = hexRgb("#5c5c62");
  const tsBlue = hexRgb("#3d84c6"); // bleu TypeScript éclairci (teinte du matériau par-dessus)
  const tsWhite = hexRgb("#ffffff");

  const blend = (x: number, y: number, color: Rgb, alpha: number) => {
    if (alpha <= 0 || x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const a = Math.min(1, alpha);
    px[i] = (px[i] ?? 0) * (1 - a) + color[0] * a;
    px[i + 1] = (px[i + 1] ?? 0) * (1 - a) + color[1] * a;
    px[i + 2] = (px[i + 2] ?? 0) * (1 - a) + color[2] * a;
    px[i + 3] = 255;
  };
  const coverage = (dist: number, halfWidth: number) =>
    Math.min(1, Math.max(0, halfWidth + 0.5 - dist));

  // Fond carrelé : damier + sous-grille 4×4 + joints (rainure + liseré),
  // comme le sol de la référence.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ti = Math.floor(x / tile), tj = Math.floor(y / tile);
      const base = (ti + tj) % 2 === 0 ? baseA : baseB;
      const i = (y * size + x) * 4;
      px[i] = base[0]; px[i + 1] = base[1]; px[i + 2] = base[2]; px[i + 3] = 255;
      const lx = x % tile, ly = y % tile;
      const sub = tile / 4;
      const onSubX = Math.min(lx % sub, sub - (lx % sub)) < 1;
      const onSubY = Math.min(ly % sub, sub - (ly % sub)) < 1;
      if (onSubX || onSubY) blend(x, y, subGrid, 0.5);
      // Points aux intersections de la sous-grille (visibles sur la référence).
      const dxSub = Math.min(lx % sub, sub - (lx % sub));
      const dySub = Math.min(ly % sub, sub - (ly % sub));
      if (dxSub < 1.6 && dySub < 1.6) blend(x, y, groove, 0.45);
      // Joint principal du carreau.
      const edge = Math.min(lx, ly, tile - 1 - lx, tile - 1 - ly);
      if (edge < 1.5) blend(x, y, groove, 0.85);
      else if (edge < 3 && (lx < 3 || ly < 3)) blend(x, y, highlight, 0.35);
    }
  }

  // Logo « udon » en filigrane centré (carreaux pairs).
  const drawUdon = (ox: number, oy: number) => {
    const w = tile * 0.64;
    const scale = w / UDON_WORDMARK_BOX.width;
    const h = UDON_WORDMARK_BOX.height * scale;
    const x0 = ox + (tile - w) / 2;
    const y0 = oy + (tile - h) / 2 - UDON_WORDMARK_BOX.top * scale;
    const segs = udonWordmarkSegments().map(([[x1, y1], [x2, y2]]) =>
      [[x0 + x1 * scale, y0 + y1 * scale], [x0 + x2 * scale, y0 + y2 * scale]] as Seg);
    const half = Math.max(1.4, scale * 0.085);
    const pad = half + 2;
    for (let y = Math.floor(y0 + UDON_WORDMARK_BOX.top * scale - pad); y < y0 + scale + pad; y++) {
      for (let x = Math.floor(x0 - pad); x < x0 + w + pad; x++) {
        let d = Infinity;
        for (const seg of segs) d = Math.min(d, distToSeg(x + 0.5, y + 0.5, seg));
        blend(x, y, udonInk, coverage(d, half) * 0.82);
      }
    }
  };

  // Logo TypeScript : carré bleu arrondi + « TS » blanc (carreaux impairs).
  const drawTs = (ox: number, oy: number) => {
    const side = tile * 0.46;
    const x0 = ox + (tile - side) / 2, y0 = oy + (tile - side) / 2;
    const radius = side * 0.09;
    for (let y = Math.floor(y0 - 1); y < y0 + side + 1; y++) {
      for (let x = Math.floor(x0 - 1); x < x0 + side + 1; x++) {
        // Distance signée au rectangle arrondi.
        const qx = Math.abs(x + 0.5 - (x0 + side / 2)) - (side / 2 - radius);
        const qy = Math.abs(y + 0.5 - (y0 + side / 2)) - (side / 2 - radius);
        const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
        blend(x, y, tsBlue, coverage(d, 0) * 0.92);
      }
    }
    const w = side * 0.72;
    const scale = w / TS_LETTERS_BOX.width;
    const h = TS_LETTERS_BOX.height * scale;
    const lx0 = x0 + (side - w) / 2, ly0 = y0 + (side - h) / 2;
    const segs = tsLettersSegments().map(([[x1, y1], [x2, y2]]) =>
      [[lx0 + x1 * scale, ly0 + y1 * scale], [lx0 + x2 * scale, ly0 + y2 * scale]] as Seg);
    const half = Math.max(1.2, scale * 0.085);
    const pad = half + 2;
    for (let y = Math.floor(ly0 - pad); y < ly0 + h + pad; y++) {
      for (let x = Math.floor(lx0 - pad); x < lx0 + w + pad; x++) {
        let d = Infinity;
        for (const seg of segs) d = Math.min(d, distToSeg(x + 0.5, y + 0.5, seg));
        blend(x, y, tsWhite, coverage(d, half));
      }
    }
  };

  for (let tj = 0; tj < 2; tj++) {
    for (let ti = 0; ti < 2; ti++) {
      if ((ti + tj) % 2 === 0) drawUdon(ti * tile, tj * tile);
      else drawTs(ti * tile, tj * tile);
    }
  }
  return px;
}

// --- Encodage PNG pur (RGB, blocs zlib stockés : aucun binaire source,
// taille maîtrisée par la résolution 512) ---

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function adler32(data: Uint8Array): number {
  let a = 1, b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

let cachedPng: Uint8Array | null = null;
/** PNG de la texture du sol par défaut (export Unity), mis en cache. */
export function defaultGroundPngBytes(size = 512): Uint8Array {
  if (cachedPng && size === 512) return cachedPng;
  const rgba = renderDefaultGroundPixels(size);
  const raw = new Uint8Array(size * (1 + size * 3));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 3);
    raw[rowStart] = 0; // filtre None
    for (let x = 0; x < size; x++) {
      const src = (y * size + x) * 4;
      const dst = rowStart + 1 + x * 3;
      raw[dst] = rgba[src] ?? 0;
      raw[dst + 1] = rgba[src + 1] ?? 0;
      raw[dst + 2] = rgba[src + 2] ?? 0;
    }
  }
  // Flux zlib : en-tête 0x78 0x01 + blocs DEFLATE stockés + Adler-32.
  const blocks: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let offset = 0; offset < raw.length; offset += 65535) {
    const chunk = raw.subarray(offset, Math.min(raw.length, offset + 65535));
    const last = offset + chunk.length >= raw.length ? 1 : 0;
    const header = new Uint8Array(5);
    header[0] = last;
    header[1] = chunk.length & 0xff;
    header[2] = (chunk.length >> 8) & 0xff;
    const nlen = 0xffff ^ chunk.length;
    header[3] = nlen & 0xff;
    header[4] = (nlen >> 8) & 0xff;
    blocks.push(header, chunk);
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, adler32(raw));
  blocks.push(adler);
  const idatLength = blocks.reduce((sum, b) => sum + b.length, 0);
  const idat = new Uint8Array(idatLength);
  let pos = 0;
  for (const block of blocks) { idat.set(block, pos); pos += block.length; }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, size);
  ihdrView.setUint32(4, size);
  ihdr[8] = 8; // profondeur 8 bits
  ihdr[9] = 2; // couleur vraie RGB
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  pos = 0;
  for (const part of parts) { png.set(part, pos); pos += part.length; }
  if (size === 512) cachedPng = png;
  return png;
}
