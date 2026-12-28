// Service worker PWA (ADR-0026, spec 10) : template + génération.
//
// Le standalone sert ce service worker dynamiquement en GET /sw.js
// (no-cache), avec la version et la liste de précache calculées depuis
// client/dist à chaque requête : tout nouveau déploiement (HTML,
// manifest ou assets hashés différents) produit un sw.js différent, le
// navigateur détecte la mise à jour et l'éditeur propose le
// rechargement (client/src/pwa.ts). Aucun fichier sw.js dans
// client/dist : le build de l'espace Muse hébergé n'y accepte qu'un
// seul bundle JS, et le service worker ne doit exister que sur le
// standalone (jamais enregistré dans l'espace hébergé).
//
// Précache = interface uniquement (page, bundles hashés, icônes,
// manifest) ; jamais og-image/llms/manifeste agent, jamais d'API
// (bypass dans le template ci-dessous).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SW_TEMPLATE = `// Service worker PWA (ADR-0026, spec 10) — démarrage hors-ligne de
// l'interface uniquement, sur le serveur auto-hébergé (standalone).
// Généré et servi dynamiquement en /sw.js par server/standalone.mjs
// (template server/pwa-sw.mjs, version + précache calculés depuis
// client/dist : aucun sw.js dans le dist, dont le build de l'espace
// hébergé n'accepte qu'un seul bundle JS). Chaque nouveau déploiement
// produit un sw.js différent, le navigateur détecte la mise à jour, et
// l'éditeur propose le rechargement (client/src/pwa.ts) — jamais de
// remplacement silencieux, jamais de version périmée piégée (no-cache).
//
// JAMAIS en cache : /actions (rooms, projet solo, préférences/TURN),
// /ai/ (proxy Gemini), /relay, /health, /docs, /vscode — données
// vivantes et secrets ne transitent pas par le cache. Seuls GET
// même-origine de l'interface et de ses assets sont gérés.
const SW_VERSION = "__SW_VERSION__";
const PRECACHE_URLS = __PRECACHE_URLS__;
const CACHE_NAME = \`unity-vrc-editor-\${SW_VERSION}\`;
const BYPASS_PREFIXES = ["/actions", "/ai/", "/relay", "/health", "/docs", "/vscode"];

function isBypassPath(pathname) {
  return BYPASS_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix.endsWith("/") ? prefix : \`\${prefix}/\`),
  );
}

self.addEventListener("install", (event) => {
  // Précache de l'interface : page, bundles hashés, icônes, manifest.
  // Pas de skipWaiting ici : une mise à jour attend l'accord de
  // l'utilisateur (message SKIP_WAITING depuis l'éditeur).
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)),
  );
});

self.addEventListener("activate", (event) => {
  // Purge des anciennes versions puis prise de contrôle des pages.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    void self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isBypassPath(url.pathname)) return;

  // Navigation : réseau d'abord (version fraîche dès qu'elle existe),
  // repli sur l'interface précachée hors-ligne. Le ?room=CODE est
  // conservé par l'URL de navigation, seul le HTML vient du cache.
  if (request.mode === "navigate") {
    event.respondWith(
      // no-cache : revalidation forcée du HTML, jamais un index périmé
      // servi par le cache HTTP du navigateur (ADR-0045).
      fetch(new Request(request, { cache: "no-cache" })).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match("./index.html")) || (await cache.match("./"))
          || new Response("Éditeur indisponible hors-ligne : reconnecte-toi puis recharge.", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8" },
          });
      }),
    );
    return;
  }

  // Assets hashés (immuables) et icônes : cache d'abord, réseau en
  // secours puis mise en cache. Le manifest et les icônes à URL stable
  // sont rafraîchis en arrière-plan (stale-while-revalidate).
  const stableName = /\\/(manifest\\.webmanifest|icon-\\d+\\.png|logo\\.png|favicon(-\\d+)?\\.png|apple-touch-icon\\.png)$/.test(url.pathname);
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      const network = fetch(request).then((response) => {
        if (response.ok) void cache.put(request, response.clone());
        return response;
      });
      if (cached) {
        if (stableName) event.waitUntil(network.catch(() => undefined));
        return cached;
      }
      return network;
    }),
  );
});
`;

export function buildServiceWorker(distDir) {
  const indexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexPath)) return null;
  const indexHtml = fs.readFileSync(indexPath, 'utf8');
  const manifestPath = path.join(distDir, 'manifest.webmanifest');
  const manifest = fs.existsSync(manifestPath) ? fs.readFileSync(manifestPath, 'utf8') : '';
  // Précache limité aux assets RÉFÉRENCÉS par index.html (ADR-0045) :
  // en production, les déploiements successifs accumulent d'anciens
  // bundles hashés dans dist/assets ; précacher tout le dossier
  // gonflait l'installation du service worker (dizaines d'anciens
  // bundles) et un seul 404 faisait échouer cache.addAll, donc la
  // mise à jour entière — l'ancien bundle restait servi.
  const referencedAssets = [...indexHtml.matchAll(/(?:src|href)="\.\/assets\/([^"]+\.(?:js|css))"/g)]
    .map((match) => `./assets/${match[1]}`);
  const precacheUrls = [...new Set([
    './',
    './index.html',
    './manifest.webmanifest',
    './assets/manifest.webmanifest',
    './assets/favicon.png',
    './assets/favicon-32.png',
    './assets/apple-touch-icon.png',
    './assets/icon-192.png',
    './assets/icon-512.png',
    './assets/logo.png',
    ...referencedAssets,
  ])];
  const version = crypto.createHash('sha256')
    .update(SW_TEMPLATE)
    .update(indexHtml)
    .update(manifest)
    .update(precacheUrls.join('\n'))
    .digest('hex')
    .slice(0, 12);
  return SW_TEMPLATE
    .replaceAll('__SW_VERSION__', version)
    .replaceAll('__PRECACHE_URLS__', JSON.stringify(precacheUrls));
}
