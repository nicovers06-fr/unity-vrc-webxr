// Payloads projet (sceneJson / prefabsJson) compressés avant envoi au
// serveur : un gros projet importé (220 GameObjects, 22 scripts) dépasse
// 1 Mio de JSON — l'ancien plafond corps HTTP du standalone détruisait la
// connexion (502 du reverse-proxy alwaysdata, bug 2026-12-28). Le JSON
// d'une scène se compresse très bien (clés répétées, scripts) : gzip +
// base64 avec préfixe "gz1:", stocké tel quel côté serveur (chaîne
// opaque, aucun changement de schéma), décompressé à la réception.
// Compatibilité : les anciens payloads JSON en clair (sans préfixe) se
// lisent tels quels ; un petit payload reste en clair (lisible en base,
// aucun coût). Si le navigateur n'a pas CompressionStream, envoi en clair
// (les plafonds serveur relevés encaissent, voir ADR-0036).

export const COMPRESSED_PROJECT_PREFIX = "gz1:";

// En dessous, le clair est plus simple et déjà petit.
const COMPRESS_MIN_CHARS = 65_536;

function bytesToBase64(bytes: Uint8Array): string {
  // Boucle + join, jamais de spread dans fromCharCode (RangeError sur les
  // gros tableaux) ; pas de dépendance SDK : le même code tourne en
  // standalone auto-hébergé.
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) {
    parts.push(String.fromCharCode(bytes[i] as number));
  }
  return btoa(parts.join(""));
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function pipeThrough(
  input: Uint8Array,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array> {
  const stream = new Blob([input as BlobPart]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function isCompressedProjectPayload(text: string): boolean {
  return text.startsWith(COMPRESSED_PROJECT_PREFIX);
}

/** Compresse si c'est utile et rentable, sinon renvoie le texte tel quel. */
export async function encodeProjectPayload(text: string): Promise<string> {
  if (text.length < COMPRESS_MIN_CHARS) return text;
  if (typeof CompressionStream === "undefined") return text;
  try {
    const gz = await pipeThrough(new TextEncoder().encode(text), new CompressionStream("gzip"));
    const encoded = COMPRESSED_PROJECT_PREFIX + bytesToBase64(gz);
    return encoded.length < text.length ? encoded : text;
  } catch {
    return text; // compression impossible : le clair part, plafonds relevés
  }
}

/** Décompresse un payload "gz1:" ; le clair (ancien format) passe tel quel. */
export async function decodeProjectPayload(text: string): Promise<string> {
  if (!isCompressedProjectPayload(text)) return text;
  if (typeof DecompressionStream === "undefined") {
    throw new Error(
      "Projet sauvegardé compressé (gz1:) mais ce navigateur ne sait pas décompresser "
      + "(DecompressionStream absent) : essaie avec Chrome/Edge récent.",
    );
  }
  const bytes = await pipeThrough(
    base64ToBytes(text.slice(COMPRESSED_PROJECT_PREFIX.length)),
    new DecompressionStream("gzip"),
  );
  return new TextDecoder().decode(bytes);
}
