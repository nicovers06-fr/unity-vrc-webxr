// Pseudo du joueur : STRICTEMENT local à ce navigateur.
//
// Le pseudo n'est jamais persisté côté serveur (ni workspace_state, ni
// projet solo, ni snapshot/ops de room) : il vit uniquement dans le
// localStorage de l'origine, pour pré-remplir le champ à la prochaine
// connexion depuis LE MÊME navigateur. Un autre navigateur / une autre
// personne voit un champ vide (ou son propre pseudo). Dans une room, le
// pseudo est envoyé au serveur uniquement pour reconnaître le créateur
// synchronisé pendant la session : aucun client ne reçoit le pseudo de
// qui que ce soit, et il n'est jamais une préférence partagée.

export const PSEUDO_STORAGE_KEY = "unity-vrc-editor-pseudo-v1";
export const PSEUDO_MAX_LENGTH = 24;

export interface PseudoStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function browserStorage(): PseudoStorage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null; // localStorage bloqué : pseudo de session uniquement.
  }
}

/** Pseudo mémorisé dans CE navigateur ("" si aucun / stockage bloqué). */
export function loadStoredPseudo(storage: PseudoStorage | null = browserStorage()): string {
  try {
    const raw = storage?.getItem(PSEUDO_STORAGE_KEY) ?? "";
    return typeof raw === "string" ? raw.slice(0, PSEUDO_MAX_LENGTH) : "";
  } catch {
    return "";
  }
}

/**
 * Mémorise le pseudo dans CE navigateur uniquement. Un pseudo vide
 * efface la valeur mémorisée (champ vide à la prochaine connexion).
 */
export function storePseudo(pseudo: string, storage: PseudoStorage | null = browserStorage()): void {
  try {
    if (!storage) return;
    const value = pseudo.slice(0, PSEUDO_MAX_LENGTH);
    if (value.trim()) storage.setItem(PSEUDO_STORAGE_KEY, value);
    else storage.removeItem(PSEUDO_STORAGE_KEY);
  } catch {
    /* stockage plein/bloqué : le pseudo reste en mémoire de session */
  }
}
