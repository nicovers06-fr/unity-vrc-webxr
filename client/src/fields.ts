// Limites des champs de formulaire, alignées sur les schémas serveur
// (server/src/actions.ts pour l'espace hébergé, server/standalone.mjs pour
// l'auto-hébergé — mêmes limites des deux côtés). Module local plutôt que
// la macro du SDK privé, pour que le client build aussi dans la CI du
// repo public. Toute limite modifiée côté serveur se répercute ici.
export const FIELDS = {
  // Blueprint ID du projet courant : solo local (IndexedDB) ou room
  // (saveScene/createRoom côté serveur, même limite 128).
  project: {
    blueprintId: { maxLength: 128 },
  },
  // Pseudo : localStorage du navigateur uniquement, jamais envoyé au
  // serveur (voir pseudoStorage.ts) — limite alignée sur joinFields.
  pseudo: { maxLength: 24 },
  savePreferences: {
    relayUrl: { maxLength: 512 },
    turnUrl: { maxLength: 512 },
    turnUser: { maxLength: 256 },
    turnCred: { maxLength: 256 },
  },
} as const;
