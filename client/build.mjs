// Build du front, sans le SDK privé de l'espace hébergé : Bun + le plugin
// Tailwind officiel (paquets publics uniquement), pour que le même build
// passe dans l'espace Muse, en local et dans la CI GitHub du repo public.
//
//     bun run build:client      (ou : bun ./client/build.mjs)
//
// Produit client/dist/index.html + client/dist/assets/*, servi tel quel
// par l'espace hébergé comme par server/standalone.mjs.
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "bun-plugin-tailwind";

const clientDir = path.dirname(fileURLToPath(import.meta.url));
const outdir = path.join(clientDir, "dist");

// Repartir d'un dist propre : pas d'assets orphelins d'un build précédent.
await rm(outdir, { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: [path.join(clientDir, "index.html")],
  outdir,
  target: "browser",
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: {
    entry: "[name].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    asset: "assets/[name]-[hash].[ext]",
  },
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

// Assets publics du logo (favicon, apple-touch-icon, icônes du manifest,
// logo, image Open Graph 1200x630 — ADR-0017) : stockés en base64 texte
// dans client/public-assets/*.png.b64, jamais en PNG binaire dans le repo
// (l'outil de push GitHub ne transporte que du texte UTF-8). Décodés ici,
// au build : les vrais PNG sont écrits à la racine de dist (URLs stables
// /favicon.png, /logo.png, /og-image.png… pour le standalone, /docs et
// les scrapers og:image / twitter:image) ET dans dist/assets/ (chemins
// relatifs ./assets/… de l'éditeur, servis aussi dans l'espace hébergé
// qui ne sert que assets/). icon-512 sert aussi de logo.png (même image
// 512x512, stockée une seule fois). Le manifest (texte) suit le même
// double emplacement ; ses icônes ./icon-*.png et son scope ../ sont
// valables depuis les deux.
const publicAssetsDir = path.join(clientDir, "public-assets");
const PNG_ASSETS = [
  ["favicon.png.b64", "favicon.png"],
  ["favicon-32.png.b64", "favicon-32.png"],
  ["apple-touch-icon.png.b64", "apple-touch-icon.png"],
  ["icon-192.png.b64", "icon-192.png"],
  ["icon-512.png.b64", "icon-512.png"],
  ["icon-512.png.b64", "logo.png"],
  ["og-image.png.b64", "og-image.png"],
];
await mkdir(path.join(outdir, "assets"), { recursive: true });
for (const [source, name] of PNG_ASSETS) {
  const base64 = await readFile(path.join(publicAssetsDir, source), "utf8");
  const png = Buffer.from(base64.replace(/\s+/g, ""), "base64");
  // Garde-fou : un .b64 corrompu ou tronqué fait échouer le build ici,
  // pas un favicon/OG cassé en production.
  if (png.length < 8 || png[0] !== 0x89 || png[1] !== 0x50 || png[2] !== 0x4e || png[3] !== 0x47) {
    console.error(`[build:client] ${source} ne se décode pas en PNG valide.`);
    process.exit(1);
  }
  await writeFile(path.join(outdir, name), png);
  await writeFile(path.join(outdir, "assets", name), png);
}
// Découverte agents (agentification tous orchestrateurs) : llms.txt et
// agent-manifest.json, générés à la racine par scripts/agent-sync.mjs,
// copiés à la racine de dist (URLs stables /llms.txt et
// /agent-manifest.json du standalone) et dans dist/assets (espace hébergé).
for (const name of ["llms.txt", "agent-manifest.json"]) {
  const content = await readFile(path.join(clientDir, "..", name), "utf8");
  await writeFile(path.join(outdir, name), content);
  await writeFile(path.join(outdir, "assets", name), content);
}
const manifest = await readFile(path.join(publicAssetsDir, "manifest.webmanifest"), "utf8");
await writeFile(path.join(outdir, "manifest.webmanifest"), manifest);
await writeFile(path.join(outdir, "assets", "manifest.webmanifest"), manifest);

// index.html référence favicon/apple-touch-icon/manifest par des
// placeholders data: (Bun refuse de bundler un href vers un fichier
// absent des sources, et les PNG sources n'existent qu'en base64) :
// réécrits ici vers les chemins relatifs réels du dist.
const PLACEHOLDERS = [
  ["data:image/png;base64,__FAVICON_64__", "./assets/favicon.png"],
  ["data:image/png;base64,__FAVICON_32__", "./assets/favicon-32.png"],
  ["data:image/png;base64,__APPLE_TOUCH_ICON__", "./assets/apple-touch-icon.png"],
  ["data:application/manifest+json,__MANIFEST__", "./assets/manifest.webmanifest"],
];
const indexPath = path.join(outdir, "index.html");
let indexHtml = await readFile(indexPath, "utf8");
for (const [placeholder, href] of PLACEHOLDERS) {
  if (!indexHtml.includes(placeholder)) {
    console.error(`[build:client] placeholder ${placeholder} introuvable dans dist/index.html.`);
    process.exit(1);
  }
  indexHtml = indexHtml.replaceAll(placeholder, href);
}
await writeFile(indexPath, indexHtml);

// Service worker PWA (ADR-0026) : aucun sw.js dans le dist — le build
// de l'espace hébergé n'y accepte qu'un seul bundle JS, et le SW ne
// doit exister que sur le standalone, qui le génère et le sert
// dynamiquement en /sw.js depuis server/pwa-sw.mjs (version + précache
// calculés depuis ce dist).

console.log(
  `[build:client] front buildé dans client/dist/ (${result.outputs.length} fichier(s), React production, Tailwind compilé).`,
);
