// Mode téléphone (spectateur) vs tablette/PC (éditeur complet).
//
// Seuil documenté (specs/ADR-0020) : un appareil est « téléphone » si
//   - la largeur du viewport est < 768 px CSS (portrait téléphone), OU
//   - le pointeur principal est tactile (coarse) ET la hauteur du
//     viewport est ≤ 500 px CSS (téléphone en paysage, ex. 844×390).
// Une tablette (768 px et plus en portrait, hauteur > 500 px en paysage,
// ex. iPad 820×1180 / 1180×820) n'est jamais « téléphone » : elle garde
// exactement la même interface et les mêmes droits d'édition que le PC.
// Une fenêtre de bureau étroite (< 768 px) passe aussi en spectateur :
// c'est le comportement sûr (aucune édition accidentelle sans panneaux).
//
// En mode téléphone : vue 3D plein écran uniquement, aucun panneau ni
// menu d'édition. En édition, spectateur strict : aucune modification
// locale, aucune op P2P, aucune sauvegarde du projet ; l'édition des
// autres créateurs de la room reste visible en direct. En Play,
// l'interaction tactile est possible (toucher un objet interactif,
// joystick, glisser pour regarder).
import { useEffect, useState } from "react";

export const PHONE_MAX_WIDTH = 767;
export const PHONE_LANDSCAPE_MAX_HEIGHT = 500;
export const PHONE_MEDIA_QUERY =
  `(max-width: ${PHONE_MAX_WIDTH}px), (pointer: coarse) and (max-height: ${PHONE_LANDSCAPE_MAX_HEIGHT}px)`;

export function isPhoneViewport(width: number, height: number, coarsePointer: boolean): boolean {
  if (width <= PHONE_MAX_WIDTH) return true;
  return coarsePointer && height <= PHONE_LANDSCAPE_MAX_HEIGHT;
}

function readPhoneMode(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(PHONE_MEDIA_QUERY).matches;
}

// Suit le viewport en direct : rotation du téléphone, redimensionnement
// de la fenêtre ou passage tablette <-> téléphone basculent le mode sans
// recharger (les droits d'édition suivent immédiatement).
export function usePhoneMode(): boolean {
  const [isPhone, setIsPhone] = useState<boolean>(readPhoneMode);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_MEDIA_QUERY);
    const onChange = () => setIsPhone(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isPhone;
}

// Outils WebMCP encore autorisés sur téléphone : lectures (readOnly,
// gérées à part) + actions qui n'éditent pas le projet (caméra, Play,
// interaction Play, rejoindre/quitter une room en spectateur, micro).
// Tout le reste (créer/modifier/supprimer, scripts, prefabs, nouveau
// projet, import, sauvegarde, création de room, VR…) est refusé en mode
// téléphone, comme dans l'interface tactile.
export const PHONE_ALLOWED_WEBMCP_TOOLS: ReadonlySet<string> = new Set([
  "focus_object",
  "frame_all",
  "zoom_camera",
  "set_play_state",
  "interact_object",
  "join_room",
  "leave_room",
  "set_microphone",
]);

export function phoneWebMcpBlocked(toolName: string, readOnly: boolean): boolean {
  if (readOnly) return false;
  return !PHONE_ALLOWED_WEBMCP_TOOLS.has(toolName);
}

export const PHONE_SPECTATOR_MESSAGE =
  "Mode téléphone spectateur : l'édition est désactivée sur mobile (vue 3D seule, aucun panneau). "
  + "Tu vois l'édition des autres créateurs en direct et tu peux passer en Play. "
  + "Pour éditer, ouvre l'éditeur sur tablette ou PC.";
