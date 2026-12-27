// Test du mode téléphone spectateur (phoneMode.ts) :
//
//   bun client/test-phone-mode.ts
//
// Vérifie le seuil téléphone/tablette documenté (largeur < 768 px, ou
// tactile + hauteur ≤ 500 px en paysage) et la politique WebMCP mobile :
// lectures et actions non éditantes autorisées, édition refusée.
import {
  PHONE_MEDIA_QUERY, isPhoneViewport, phoneWebMcpBlocked,
} from "./src/phoneMode";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// Téléphones : portrait étroit, paysage tactile bas.
check("téléphone portrait 390×844 tactile = téléphone", isPhoneViewport(390, 844, true));
check("téléphone portrait 430×932 tactile = téléphone", isPhoneViewport(430, 932, true));
check("téléphone paysage 844×390 tactile = téléphone", isPhoneViewport(844, 390, true));
check("fenêtre bureau étroite 700×900 souris = spectateur (sûr)", isPhoneViewport(700, 900, false));
check("767 px = téléphone (borne incluse)", isPhoneViewport(767, 1024, true));

// Tablettes : mêmes droits et même interface que PC, jamais téléphone.
check("tablette portrait 820×1180 tactile = PAS téléphone", !isPhoneViewport(820, 1180, true));
check("tablette portrait 768×1024 tactile = PAS téléphone", !isPhoneViewport(768, 1024, true));
check("tablette paysage 1180×820 tactile = PAS téléphone", !isPhoneViewport(1180, 820, true));
check("tablette paysage 1024×768 tactile = PAS téléphone", !isPhoneViewport(1024, 768, true));

// PC : jamais téléphone, même fenêtre basse à la souris.
check("desktop 1440×900 = PAS téléphone", !isPhoneViewport(1440, 900, false));
check("desktop bas 1280×480 souris = PAS téléphone", !isPhoneViewport(1280, 480, false));

check("media query documentée", PHONE_MEDIA_QUERY === "(max-width: 767px), (pointer: coarse) and (max-height: 500px)", PHONE_MEDIA_QUERY);

// WebMCP mobile : lecture toujours ok, Play/room/micro ok, édition refusée.
check("WebMCP lecture autorisée sur téléphone", !phoneWebMcpBlocked("list_objects", true));
check("WebMCP Play autorisé sur téléphone", !phoneWebMcpBlocked("set_play_state", false));
check("WebMCP interaction Play autorisée", !phoneWebMcpBlocked("interact_object", false));
check("WebMCP rejoindre une room (spectateur) autorisé", !phoneWebMcpBlocked("join_room", false));
check("WebMCP création d'objet refusée sur téléphone", phoneWebMcpBlocked("create_object", false));
check("WebMCP suppression refusée sur téléphone", phoneWebMcpBlocked("delete_object", false));
check("WebMCP transform refusé sur téléphone", phoneWebMcpBlocked("set_transform", false));
check("WebMCP script refusé sur téléphone", phoneWebMcpBlocked("update_script", false));
check("WebMCP nouveau projet refusé sur téléphone", phoneWebMcpBlocked("new_project", false));
check("WebMCP sauvegarde refusée sur téléphone", phoneWebMcpBlocked("save_project", false));
check("WebMCP création de room refusée sur téléphone", phoneWebMcpBlocked("create_room", false));

if (failed) {
  console.error("test-phone-mode : ÉCHECS ci-dessus");
  process.exit(1);
}
console.log("test-phone-mode : tout passe");
