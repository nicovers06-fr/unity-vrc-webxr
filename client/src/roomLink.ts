// Partage d'une room par lien : le code voyage dans l'URL, format
// ?room=MAP-XXXX-XXXX (paramètre de requête, lisible et copiable).
// À la lecture, le format #room=MAP-XXXX-XXXX est aussi accepté (liens
// fabriqués à la main), mais les liens générés ici sont toujours en
// ?room=.
//
// JAMAIS de pseudo dans l'URL (ADR-0021) : le lien ne contient que le
// code de la room. Le pseudo de l'invité vient de son propre
// localStorage (auto-saisie) ou de sa saisie dans la popup de
// démarrage ; aucun paramètre pseudo/name/player n'est généré ni
// propagé depuis l'URL courante.
//
// Base du lien : en standalone (production auto-hébergée), l'origine +
// le chemin courants — le lien pointe donc sur la même instance que
// celle qui héberge la room. Dans l'espace Muse hébergé, l'URL de la
// fenêtre intégrée n'est pas partageable : on pointe sur la production
// publique, comme Help > Documentation.

export const ROOM_LINK_PARAM = "room";
export const PRODUCTION_EDITOR_URL = "https://unity-multi-vrc.nicovers06.fr/";

// Paramètres d'identité à ne jamais propager dans un lien de room.
const IDENTITY_PARAMS = ["pseudo", "name", "player", "username"] as const;

/**
 * Normalise un code de room saisi ou lu dans une URL : majuscules,
 * espaces retirés, forme compacte MAPXXXXXXXX acceptée et reformatée
 * en MAP-XXXX-XXXX. Renvoie null si ce n'est pas un code généré par
 * l'éditeur (MAP-XXXX-XXXX, caractères alphanumériques).
 */
export function normalizeRoomCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const compact = raw.trim().toUpperCase().replace(/[\s-]/g, "");
  const match = /^MAP([A-Z0-9]{4})([A-Z0-9]{4})$/.exec(compact);
  if (!match) return null;
  return `MAP-${match[1]}-${match[2]}`;
}

export interface ParsedRoomLink {
  /** Code normalisé si le lien contient un code valide, sinon null. */
  code: string | null;
  /** Vrai si un paramètre room est présent mais illisible. */
  invalid: boolean;
}

/** Lit le code de room d'une URL (?room= prioritaire, #room= en repli). */
export function parseRoomLink(url: string | URL): ParsedRoomLink {
  let parsed: URL;
  try {
    parsed = typeof url === "string" ? new URL(url) : url;
  } catch {
    return { code: null, invalid: false };
  }
  const fromQuery = parsed.searchParams.get(ROOM_LINK_PARAM);
  if (fromQuery !== null) {
    const code = normalizeRoomCode(fromQuery);
    return { code, invalid: code === null };
  }
  const hash = parsed.hash.replace(/^#/, "");
  if (hash) {
    const fromHash = new URLSearchParams(hash).get(ROOM_LINK_PARAM);
    if (fromHash !== null) {
      const code = normalizeRoomCode(fromHash);
      return { code, invalid: code === null };
    }
  }
  return { code: null, invalid: false };
}

/**
 * Construit le lien de partage ?room=CODE à partir d'une base : les
 * paramètres d'identité éventuels de la base sont retirés, le fragment
 * est effacé, aucun pseudo n'est ajouté. Null si code invalide.
 */
export function buildRoomLink(base: string | URL, code: string): string | null {
  const normalized = normalizeRoomCode(code);
  if (!normalized) return null;
  let url: URL;
  try {
    url = typeof base === "string" ? new URL(base) : new URL(base.toString());
  } catch {
    return null;
  }
  for (const param of IDENTITY_PARAMS) url.searchParams.delete(param);
  url.searchParams.set(ROOM_LINK_PARAM, normalized);
  url.hash = "";
  return url.toString();
}

/**
 * Base partageable du lien : origine + chemin courants en standalone
 * (même instance que la room), production publique depuis l'espace
 * hébergé (URL interne non partageable).
 */
export function roomLinkBaseUrl(standalone: boolean, currentUrl: string): string {
  if (!standalone) return PRODUCTION_EDITOR_URL;
  try {
    const url = new URL(currentUrl);
    return `${url.origin}${url.pathname}`;
  } catch {
    return PRODUCTION_EDITOR_URL;
  }
}

/** Lien de partage complet pour la room active (null si code invalide). */
export function buildCurrentRoomLink(
  code: string,
  standalone: boolean,
  currentUrl: string,
): string | null {
  return buildRoomLink(roomLinkBaseUrl(standalone, currentUrl), code);
}

/**
 * URL courante avec le paramètre room posé (code) ou retiré (null),
 * pour history.replaceState en standalone : l'adresse affichée reste
 * partageable tant qu'on est dans la room, et propre après la sortie.
 */
export function withRoomParam(currentUrl: string, code: string | null): string {
  try {
    const url = new URL(currentUrl);
    const normalized = code ? normalizeRoomCode(code) : null;
    if (normalized) url.searchParams.set(ROOM_LINK_PARAM, normalized);
    else url.searchParams.delete(ROOM_LINK_PARAM);
    for (const param of IDENTITY_PARAMS) url.searchParams.delete(param);
    return url.toString();
  } catch {
    return currentUrl;
  }
}
