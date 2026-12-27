// Test du partage de room par lien (roomLink.ts) :
//
//   bun client/test-room-link.ts
//
// Vérifie le format ?room=MAP-XXXX-XXXX, la lecture (?room= et repli
// #room=), la normalisation, l'absence totale de pseudo dans le lien,
// la base standalone (même origine) vs espace hébergé (production),
// et le nettoyage du paramètre à la sortie de room.
import {
  PRODUCTION_EDITOR_URL, buildCurrentRoomLink, buildRoomLink,
  normalizeRoomCode, parseRoomLink, roomLinkBaseUrl, withRoomParam,
} from "./src/roomLink";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

const CODE = "MAP-AB3D-EF7H";

// Normalisation.
check("code déjà normalisé", normalizeRoomCode(CODE) === CODE);
check("minuscules et espaces", normalizeRoomCode("  map-ab3d-ef7h ") === CODE);
check("forme compacte sans tirets", normalizeRoomCode("MAPAB3DEF7H") === CODE);
check("code illisible refusé", normalizeRoomCode("bonjour") === null);
check("code trop court refusé", normalizeRoomCode("MAP-AB3D") === null);
check("vide/null refusés", normalizeRoomCode("") === null && normalizeRoomCode(null) === null);

// Construction du lien : format ?room=, jamais de pseudo.
const link = buildRoomLink("https://unity-multi-vrc.nicovers06.fr/", CODE);
check("lien ?room=CODE", link === `https://unity-multi-vrc.nicovers06.fr/?room=${CODE}`, link ?? "null");
const dirty = buildRoomLink(
  "https://exemple.fr/editeur?pseudo=Nicolas&name=Nico&player=1#room=MAP-XXXX-XXXX",
  CODE.toLowerCase(),
);
check("pseudo/identité jamais propagés, fragment effacé",
  dirty === `https://exemple.fr/editeur?room=${CODE}`, dirty ?? "null");
check("code invalide : pas de lien", buildRoomLink("https://exemple.fr/", "nimporte") === null);

// Lecture du lien.
check("lecture ?room=", parseRoomLink(`https://exemple.fr/?room=${CODE}`).code === CODE);
check("lecture ?room= minuscules",
  parseRoomLink("https://exemple.fr/?room=map-ab3d-ef7h").code === CODE);
check("repli #room=", parseRoomLink(`https://exemple.fr/#room=${CODE}`).code === CODE);
check("?room= prioritaire sur #room=",
  parseRoomLink(`https://exemple.fr/?room=${CODE}#room=MAP-ZZZZ-ZZZZ`).code === CODE);
const invalid = parseRoomLink("https://exemple.fr/?room=pas-un-code");
check("paramètre illisible signalé", invalid.code === null && invalid.invalid);
const absent = parseRoomLink("https://exemple.fr/");
check("sans paramètre : ni code ni erreur", absent.code === null && !absent.invalid);
check("URL illisible : pas de crash", parseRoomLink("::pas une url::").code === null);

// Base selon le contexte : standalone = même instance, espace = production.
check("base standalone : origine + chemin courants",
  roomLinkBaseUrl(true, "https://unity-multi-vrc.nicovers06.fr/?room=MAP-XXXX-XXXX#x")
    === "https://unity-multi-vrc.nicovers06.fr/");
check("base espace hébergé : production publique",
  roomLinkBaseUrl(false, "https://interne.example/iframe?x=1") === PRODUCTION_EDITOR_URL);
check("lien complet depuis l'espace : production + ?room=",
  buildCurrentRoomLink(CODE, false, "https://interne.example/iframe")
    === `${PRODUCTION_EDITOR_URL}?room=${CODE}`);
check("lien complet standalone auto-hébergé : son domaine",
  buildCurrentRoomLink(CODE, true, "https://maps.exemple.fr/editeur/")
    === `https://maps.exemple.fr/editeur/?room=${CODE}`);

// Aller-retour : le lien généré se relit tel quel.
check("aller-retour génération/lecture",
  link !== null && parseRoomLink(link).code === CODE);

// Adresse affichée (replaceState standalone) : posée en room, retirée après.
check("withRoomParam pose le code",
  withRoomParam("https://exemple.fr/", CODE) === `https://exemple.fr/?room=${CODE}`);
check("withRoomParam retire le code à la sortie",
  withRoomParam(`https://exemple.fr/?room=${CODE}`, null) === "https://exemple.fr/");
check("withRoomParam ne garde aucun pseudo",
  !withRoomParam("https://exemple.fr/?pseudo=Nicolas", CODE).includes("pseudo"));

if (failed) process.exit(1);
console.log("Tous les tests lien de room passent.");
