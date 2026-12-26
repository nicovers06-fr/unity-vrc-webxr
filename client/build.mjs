// Build du front, sans le SDK privé de l'espace hébergé : Bun + le plugin
// Tailwind officiel (paquets publics uniquement), pour que le même build
// passe dans l'espace Muse, en local et dans la CI GitHub du repo public.
//
//     bun run build:client      (ou : bun ./client/build.mjs)
//
// Produit client/dist/index.html + client/dist/assets/*, servi tel quel
// par l'espace hébergé comme par server/standalone.mjs.
import { rm } from "node:fs/promises";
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

console.log(
  `[build:client] front buildé dans client/dist/ (${result.outputs.length} fichier(s), React production, Tailwind compilé).`,
);
