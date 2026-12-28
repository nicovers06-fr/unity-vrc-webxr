// Test du sol par défaut (damier Udon / TypeScript) :
//
//   bun client/test-ground-texture.ts
//
// Texture procédurale (groundTexture.ts) appliquée au Ground du modèle
// « Map VRChat » (defaultScene) uniquement : gris carrelé façon scène
// par défaut VRChat, logos Udon et TypeScript en alternance. Les
// projets existants (ancien JSON sans textureId) ne sont pas touchés.
// Export Unity : vrai PNG Assets/Textures/ + .meta, _MainTex du .mat
// référencé par GUID, README documenté ; réouverture zip (round-trip
// exact et import générique) reconnaît la texture.
import {
  buildUnityExport, defaultScene, makeObject, materialName, parseSceneJson,
  zipFiles, type SceneData,
} from "./src/model";
import {
  DEFAULT_GROUND_COLOR, DEFAULT_GROUND_TEXTURE_FILE, DEFAULT_GROUND_TEXTURE_ID,
  DEFAULT_GROUND_TILING, defaultGroundPngBytes, renderDefaultGroundPixels,
} from "./src/groundTexture";
import { normalizeMaterial } from "./src/shaders";
import { importProjectZip } from "./src/projectZip";

let failed = false;
const check = (name: string, cond: boolean, extra = "") => {
  console.log(`${cond ? "OK " : "ÉCHEC"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failed = true;
};

// 1. Modèle par défaut : Ground texturé, les autres objets non.
const scene: SceneData = defaultScene("SolDefaut");
const ground = scene.objects.find((o) => o.name === "Ground");
check("Ground présent dans le modèle", Boolean(ground));
check("Ground : couleur gris foncé de la référence", ground?.color === DEFAULT_GROUND_COLOR, ground?.color);
check("Ground : texture Udon/TypeScript", ground?.material.textureId === DEFAULT_GROUND_TEXTURE_ID);
check("Ground : tiling damier", ground?.material.tilingX === DEFAULT_GROUND_TILING
  && ground?.material.tilingY === DEFAULT_GROUND_TILING);
check("autres objets sans texture",
  scene.objects.filter((o) => o !== ground).every((o) => !o.material.textureId));
const plane = makeObject("plane", scene);
check("plane ajouté à la main : pas de texture imposée", plane.material.textureId === "");

// 2. Projets existants intacts : ancien JSON (sol sans textureId)
// relu tel quel, aucune texture ajoutée en douce.
const old = parseSceneJson(JSON.stringify({
  name: "AncienProjet",
  objects: [{
    id: "g", name: "Ground", kind: "plane", color: "#707a88", roughness: 0.6, metalness: 0,
    material: { shaderId: "standard", tilingX: 1, tilingY: 1 },
  }],
  scripts: [],
}));
check("ancien Ground : couleur conservée", old.objects[0]?.color === "#707a88");
check("ancien Ground : aucune texture ajoutée", old.objects[0]?.material.textureId === "");
check("textureId inconnu normalisé en aucune",
  normalizeMaterial({ textureId: "autre-texture" }).textureId === "");

// 3. Raster procédural : damier alterné (encre Udon sombre sur les
// carreaux pairs, bleu TypeScript sur les impairs), déterministe.
const size = 512;
const px = renderDefaultGroundPixels(size);
const at = (x: number, y: number): [number, number, number] => {
  const i = (y * size + x) * 4;
  return [px[i] ?? 0, px[i + 1] ?? 0, px[i + 2] ?? 0];
};
const countWhere = (x0: number, y0: number, pred: (r: number, g: number, b: number) => boolean) => {
  let n = 0;
  for (let y = y0; y < y0 + size / 2; y++) {
    for (let x = x0; x < x0 + size / 2; x++) {
      const [r, g, b] = at(x, y);
      if (pred(r, g, b)) n++;
    }
  }
  return n;
};
const isUdonInk = (r: number, g: number, b: number) => r < 130 && Math.abs(r - g) < 18 && Math.abs(g - b) < 18;
const isTsBlue = (r: number, g: number, b: number) => b > 140 && b > r + 50;
check("carreau (0,0) : logo Udon présent", countWhere(0, 0, isUdonInk) > 800);
check("carreau (0,0) : pas de bleu TS", countWhere(0, 0, isTsBlue) === 0);
check("carreau (1,0) : logo TypeScript bleu présent", countWhere(size / 2, 0, isTsBlue) > 3000);
check("carreau (1,1) : logo Udon (alternance)", countWhere(size / 2, size / 2, isUdonInk) > 800);
check("carreau (0,1) : logo TypeScript (alternance)", countWhere(0, size / 2, isTsBlue) > 3000);
const rasterA = renderDefaultGroundPixels(64);
const rasterB = renderDefaultGroundPixels(64);
check("raster déterministe", rasterA.every((v, i) => v === rasterB[i]));

// 4. PNG exporté : signature, IHDR 512×512, décodable (zlib stocké).
const png = defaultGroundPngBytes();
check("PNG : signature", png[0] === 0x89 && png[1] === 0x50 && png[2] === 0x4e && png[3] === 0x47);
const ihdr = new DataView(png.buffer, png.byteOffset, png.byteLength);
check("PNG : 512×512", ihdr.getUint32(16) === 512 && ihdr.getUint32(20) === 512);

// 5. Export Unity : PNG + .meta, _MainTex référencé, README.
const files = buildUnityExport(scene);
const texFile = files.find((f) => f.path === `Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}`);
check("export : PNG de la texture présent", Boolean(texFile?.binary?.length));
const texMeta = files.find((f) => f.path === `Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}.meta`);
const texGuid = /guid: ([0-9a-f]{32})/.exec(texMeta?.content ?? "")?.[1] ?? "";
check("export : .meta TextureImporter + GUID",
  Boolean(texGuid) && (texMeta?.content.includes("TextureImporter:") ?? false));
const groundMat = files.find((f) => ground && f.path === `Assets/Materials/${materialName(ground)}.mat`)?.content ?? "";
check("export : nom du matériau suffixé udon-ts", ground ? materialName(ground).endsWith("_udon-ts") : false,
  ground ? materialName(ground) : "");
check("export : _MainTex référence la texture par GUID",
  groundMat.includes(`m_Texture: {fileID: 2800000, guid: ${texGuid}, type: 3}`));
check("export : tiling du sol reporté",
  groundMat.includes(`m_Scale: {x: ${DEFAULT_GROUND_TILING}, y: ${DEFAULT_GROUND_TILING}}`));
check("export : commentaire texture dans le .mat",
  groundMat.includes(`# Texture : Assets/Textures/${DEFAULT_GROUND_TEXTURE_FILE}`));
const readme = files.find((f) => f.path === "README-VRChat.md")?.content ?? "";
check("export : README mentionne Assets/Textures", readme.includes("Assets/Textures"));
const noTexFiles = buildUnityExport(old);
check("export sans texture : aucun PNG",
  !noTexFiles.some((f) => f.path.startsWith("Assets/Textures/")));

// 6. Round-trip zip exact + import générique (texture reconnue).
const blob = zipFiles(files);
const imported = await importProjectZip(new Uint8Array(await blob.arrayBuffer()));
const importedGround = imported.scene.objects.find((o) => o.name === "Ground");
check("round-trip zip : texture conservée",
  importedGround?.material.textureId === DEFAULT_GROUND_TEXTURE_ID);
check("round-trip zip : couleur conservée", importedGround?.color === DEFAULT_GROUND_COLOR);
// Import générique : même zip sans les métadonnées de round-trip.
const genericFiles = files.filter((f) =>
  f.path !== "VRChatEditorProject.json" && !f.path.endsWith(".scene.json"));
const generic = await importProjectZip(
  new Uint8Array(await zipFiles(genericFiles).arrayBuffer()),
);
const genericGround = generic.scene.objects.find((o) => o.name === "Ground");
check("import générique : texture reconnue au commentaire du .mat",
  genericGround?.material.textureId === DEFAULT_GROUND_TEXTURE_ID,
  genericGround?.material.textureId);

if (failed) {
  console.error("test-ground-texture : ÉCHECS ci-dessus");
  process.exit(1);
}
console.log("test-ground-texture : tout passe");
