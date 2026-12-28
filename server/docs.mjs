// Documentation utilisateur publique, servie par le serveur standalone
// sur /docs (page d'accueil + navigation) et /docs/<page>.md (Markdown brut).
//
// Périmètre strict, par construction : seuls les fichiers Markdown du
// dossier docs/utilisateur/ sont servis, et uniquement ceux dont le nom
// figure dans DOC_PAGES ci-dessous (liste blanche, aucun parcours de
// dossier). Les specs fonctionnelles (docs/specs/) et les ADR (docs/adr/)
// vivent dans le repo uniquement : ils ne sont ni copiés dans le bundle de
// déploiement (scripts/bundle.mjs) ni servis sous aucune route ici —
// /docs/specs, /docs/adr et tout chemin inconnu répondent 404.
//
// Zéro dépendance (Node >= 18), comme le reste du serveur : le rendu
// Markdown ci-dessous couvre le sous-ensemble utilisé par la documentation
// utilisateur (titres, paragraphes, listes, tableaux, blocs de code,
// citations, liens, gras/italique/code en ligne). Tout le texte est échappé
// avant insertion HTML : un .md ne peut pas injecter de HTML/JS.
import fs from 'node:fs';
import path from 'node:path';

// Ordre de lecture de la documentation (navigation + précédent/suivant).
// Ajouter une page = créer docs/utilisateur/<slug>.md et l'ajouter ici.
export const DOC_PAGES = [
  'index',
  'demarrage',
  'interface',
  'projet',
  'objets-composants',
  'shaders',
  'scripts',
  'multi-joueurs',
  'vr-quest',
  'export-vrchat',
  'webmcp',
  'agents',
  'ia',
  'raccourcis',
  'pwa-installation',
  'auto-hebergement',
  'depannage',
];

const escapeHtml = (text) => text
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

function slugify(text) {
  return text
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Liens internes de la doc : les .md écrivent des liens relatifs
// (demarrage.md, scripts.md#ancre) qui deviennent /docs/<slug> au rendu.
// Seuls http(s), /docs, les ancres et les .md relatifs sont autorisés.
function rewriteHref(href) {
  const clean = href.trim();
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('#')) return clean;
  if (clean === '/docs' || clean.startsWith('/docs/') || clean === '/') return clean;
  const md = /^([a-z0-9-]+)\.md(#[a-z0-9-]+)?$/i.exec(clean);
  if (md) {
    const slug = md[1].toLowerCase();
    if (!DOC_PAGES.includes(slug)) return '#';
    return (slug === 'index' ? '/docs' : `/docs/${slug}`) + (md[2] ?? '');
  }
  return '#';
}

function renderInline(text) {
  // Code en ligne d'abord, protégé par des marqueurs, puis le reste.
  const codes = [];
  let out = text.replace(/`([^`]+)`/g, (_m, code) => {
    codes.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  out = escapeHtml(out);
  // Images Markdown : src même origine à la racine (logo) ou https.
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_m, alt, src) => {
    const clean = src.replace(/&amp;/g, '&');
    if (!/^\/[a-z0-9._-]+$/i.test(clean) && !/^https:\/\//i.test(clean)) return alt;
    return `<img src="${escapeHtml(clean)}" alt="${alt}" loading="lazy">`;
  });
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label, href) => {
    const target = rewriteHref(href.replace(/&amp;/g, '&'));
    const external = /^https?:\/\//i.test(target);
    return `<a href="${escapeHtml(target)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i) => codes[Number(i)] ?? '');
  return out;
}

export function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;
  const isTableSep = (line) => /^\|?[\s:|-]+\|?$/.test(line) && line.includes('-');
  const splitRow = (line) => line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) { i += 1; continue; }

    // Bloc de code clôturé
    const fence = /^```(\w*)\s*$/.exec(trimmed);
    if (fence) {
      const buf = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test((lines[i] ?? '').trim())) {
        buf.push(lines[i] ?? '');
        i += 1;
      }
      i += 1; // clôture
      html.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`);
      continue;
    }

    // Titre
    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].replace(/\s+#+\s*$/, '');
      html.push(`<h${level} id="${slugify(text)}">${renderInline(text)}</h${level}>`);
      i += 1;
      continue;
    }

    // Séparateur
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) { html.push('<hr>'); i += 1; continue; }

    // Citation
    if (trimmed.startsWith('> ')) {
      const buf = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        buf.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i += 1;
      }
      html.push(`<blockquote>${renderMarkdown(buf.join('\n'))}</blockquote>`);
      continue;
    }

    // Tableau
    if (trimmed.startsWith('|') && i + 1 < lines.length && isTableSep((lines[i + 1] ?? '').trim())) {
      const head = splitRow(trimmed);
      i += 2;
      const rows = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(splitRow((lines[i] ?? '').trim()));
        i += 1;
      }
      html.push(
        '<div class="table-wrap"><table><thead><tr>'
        + head.map((c) => `<th>${renderInline(c)}</th>`).join('')
        + '</tr></thead><tbody>'
        + rows.map((r) => `<tr>${head.map((_c, j) => `<td>${renderInline(r[j] ?? '')}</td>`).join('')}</tr>`).join('')
        + '</tbody></table></div>',
      );
      continue;
    }

    // Listes (puces ou numérotées, un niveau d'imbrication par indentation)
    const listItem = /^(\s*)([-*]|\d+\.)\s+(.+)$/.exec(line);
    if (listItem) {
      const ordered = /\d/.test(listItem[2]);
      const items = [];
      while (i < lines.length) {
        const m = /^(\s*)([-*]|\d+\.)\s+(.+)$/.exec(lines[i] ?? '');
        if (!m) break;
        items.push({ depth: Math.floor(m[1].length / 2), text: m[3] });
        i += 1;
        // Ligne de continuation indentée appartenant à l'item courant.
        while (i < lines.length && /^ {2,}\S/.test(lines[i] ?? '')
          && !/^(\s*)([-*]|\d+\.)\s+/.test(lines[i] ?? '')) {
          items[items.length - 1].text += ` ${(lines[i] ?? '').trim()}`;
          i += 1;
        }
      }
      const tag = ordered ? 'ol' : 'ul';
      let out = `<${tag}>`;
      let depth = 0;
      for (const item of items) {
        if (item.depth > depth) { out += `<${tag}>`; depth = item.depth; }
        else if (item.depth < depth) { out += `</${tag}>`; depth = item.depth; }
        out += `<li>${renderInline(item.text)}</li>`;
      }
      while (depth > 0) { out += `</${tag}>`; depth -= 1; }
      out += `</${tag}>`;
      html.push(out);
      continue;
    }

    // Paragraphe (jusqu'à la prochaine ligne vide ou structure)
    const buf = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = (lines[i] ?? '').trim();
      if (!next || /^(#{1,4}\s|```|>\s|[-*]\s|\d+\.\s|\|)/.test(next)) break;
      buf.push(next);
      i += 1;
    }
    html.push(`<p>${renderInline(buf.join(' '))}</p>`);
  }
  return html.join('\n');
}

function pageTitle(markdown, slug) {
  const m = /^#\s+(.+)$/m.exec(markdown);
  return m ? m[1].trim() : slug;
}

function readPage(docsDir, slug) {
  if (!DOC_PAGES.includes(slug)) return null;
  try {
    return fs.readFileSync(path.join(docsDir, `${slug}.md`), 'utf8');
  } catch {
    return null;
  }
}

export function docsAvailable(docsDir) {
  return readPage(docsDir, 'index') !== null;
}

const DOC_CSS = `
:root{color-scheme:dark;--bg:#1e2126;--surface:#2b2f36;--panel:#2f333b;--header:#23262c;--text:#e8eaed;--dim:#9aa4b2;--border:#191c20;--accent:#ff7a1a;--cyan:#2dd4ee;--sel:#2c5d8a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font-family:"Segoe UI",system-ui,-apple-system,sans-serif;line-height:1.65}
header{position:sticky;top:0;background:var(--header);border-bottom:1px solid var(--border);padding:.65rem 1rem;display:flex;align-items:center;gap:1rem;z-index:10}
header .brand{font-weight:600;display:flex;align-items:center;gap:.55rem}header .brand span{color:var(--accent)}header .brand img{width:28px;height:28px;border-radius:4px;display:block}
header a{color:var(--cyan);text-decoration:none;font-size:.92rem}header a:hover{text-decoration:underline}
header .spacer{flex:1}
.layout{display:grid;grid-template-columns:232px minmax(0,1fr);max-width:1180px;margin:0 auto}
nav{padding:1.25rem .75rem;border-right:1px solid var(--border)}
nav a{display:block;padding:.38rem .6rem;border-radius:4px;color:var(--dim);text-decoration:none;font-size:.93rem}
nav a:hover{background:var(--surface);color:var(--text)}
nav a.active{background:var(--sel);color:#fff}
main{padding:1.5rem 2rem 3rem;min-width:0;max-width:52rem}
main img{max-width:min(220px,60vw);height:auto;border-radius:8px;display:block;margin:.5rem 0 1rem}
h1{font-size:1.7rem;line-height:1.25;margin:.2rem 0 1rem}
h2{font-size:1.3rem;margin:1.9rem 0 .6rem;padding-bottom:.3rem;border-bottom:1px solid var(--surface)}
h3{font-size:1.08rem;margin:1.4rem 0 .45rem}h4{font-size:1rem;margin:1.1rem 0 .4rem}
p,li{font-size:.98rem}a{color:var(--cyan)}
code{font-family:ui-monospace,Consolas,"SF Mono",monospace;font-size:.88em;background:#14161a;padding:.12em .35em;border-radius:3px}
pre{background:#14161a;border:1px solid var(--border);border-radius:6px;padding:.9rem 1rem;overflow-x:auto}
pre code{background:none;padding:0;font-size:.86rem;line-height:1.55}
blockquote{margin:1rem 0;padding:.6rem 1rem;border-left:3px solid var(--accent);background:var(--panel);border-radius:0 6px 6px 0}
blockquote p{margin:.3rem 0}
.table-wrap{overflow-x:auto;margin:1rem 0}
table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{border:1px solid var(--surface);padding:.45rem .6rem;text-align:left;vertical-align:top}
th{background:var(--header)}
hr{border:none;border-top:1px solid var(--surface);margin:2rem 0}
.pager{display:flex;justify-content:space-between;gap:1rem;margin-top:2.5rem;padding-top:1rem;border-top:1px solid var(--surface);font-size:.93rem}
footer{color:var(--dim);font-size:.85rem;margin-top:1.25rem}
@media (max-width:820px){.layout{grid-template-columns:minmax(0,1fr)}nav{border-right:none;border-bottom:1px solid var(--border);display:flex;flex-wrap:wrap;gap:.25rem;padding:.75rem}main{padding:1.25rem 1rem 2.5rem}}
`;

function renderPage(docsDir, slug, markdown) {
  const title = pageTitle(markdown, slug);
  const nav = DOC_PAGES.map((s) => {
    const md = readPage(docsDir, s);
    if (md === null) return '';
    const label = s === 'index' ? 'Accueil' : pageTitle(md, s);
    const href = s === 'index' ? '/docs' : `/docs/${s}`;
    return `<a href="${href}"${s === slug ? ' class="active" aria-current="page"' : ''}>${escapeHtml(label)}</a>`;
  }).join('');
  const idx = DOC_PAGES.indexOf(slug);
  const prev = idx > 0 ? DOC_PAGES[idx - 1] : null;
  const next = idx >= 0 && idx < DOC_PAGES.length - 1 ? DOC_PAGES[idx + 1] : null;
  const pagerLink = (s, prefix) => {
    if (!s) return '<span></span>';
    const md = readPage(docsDir, s);
    const label = s === 'index' ? 'Accueil' : pageTitle(md ?? '', s);
    return `<a href="${s === 'index' ? '/docs' : `/docs/${s}`}">${prefix} ${escapeHtml(label)}</a>`;
  };
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Documentation de l'éditeur de map Unity WebXR VRChat</title>
<meta name="description" content="Documentation utilisateur de l'éditeur de map Unity WebXR VRChat : démarrage, interface, multi-joueurs, scripts TypeScript/Udon#, export VRChat et auto-hébergement.">
<meta name="theme-color" content="#18141c">
<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Éditeur de map Unity WebXR VRChat">
<meta property="og:title" content="${escapeHtml(title)} — Documentation de l'éditeur de map Unity WebXR VRChat">
<meta property="og:description" content="Documentation utilisateur de l'éditeur de map Unity WebXR VRChat : démarrage, interface, multi-joueurs, scripts TypeScript/Udon#, export VRChat et auto-hébergement.">
<meta property="og:url" content="https://unity-multi-vrc.nicovers06.fr${slug === 'index' ? '/docs' : `/docs/${slug}`}">
<meta property="og:image" content="https://unity-multi-vrc.nicovers06.fr/og-image.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Logo de l'éditeur : cube low-poly surmonté d'un casque VR, trois avatars boule-à-2-yeux en orbite.">
<meta property="og:locale" content="fr_FR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(title)} — Documentation de l'éditeur de map Unity WebXR VRChat">
<meta name="twitter:description" content="Documentation utilisateur de l'éditeur de map Unity WebXR VRChat : démarrage, interface, multi-joueurs, scripts TypeScript/Udon#, export VRChat et auto-hébergement.">
<meta name="twitter:image" content="https://unity-multi-vrc.nicovers06.fr/og-image.png">
<style>${DOC_CSS}</style>
</head>
<body>
<header>
  <span class="brand"><img src="/logo.png" alt="Logo de l'éditeur de map Unity WebXR VRChat" width="28" height="28">Éditeur de map <span>Unity WebXR VRChat</span></span>
  <span class="spacer"></span>
  <a href="/docs">Documentation</a>
  <a href="/">Ouvrir l'éditeur</a>
</header>
<div class="layout">
<nav aria-label="Sommaire de la documentation">${nav}</nav>
<main>
${renderMarkdown(markdown)}
<div class="pager">${pagerLink(prev, '←')}${pagerLink(next, '→')}</div>
<footer>Page aussi disponible en Markdown brut : <a href="/docs/${slug}.md">/docs/${slug}.md</a></footer>
</main>
</div>
</body>
</html>
`;
}

function send(res, method, status, contentType, body) {
  res.writeHead(status, { 'content-type': contentType, 'cache-control': 'no-cache' });
  res.end(method === 'HEAD' ? undefined : body);
}

/**
 * Sert /docs et /docs/<page> (+ .md brut) depuis docsDir (docs/utilisateur).
 * Renvoie true si la requête concerne la documentation (y compris les 404 :
 * toute page hors liste blanche, specs et ADR compris, est introuvable).
 */
export function serveDocs(req, res, pathname, docsDir) {
  if (pathname !== '/docs' && !pathname.startsWith('/docs/')) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, req.method, 405, 'text/plain; charset=utf-8', 'Méthode non autorisée.\n');
    return true;
  }
  const notFound = () => send(
    res, req.method, 404, 'text/plain; charset=utf-8',
    'Documentation introuvable : voir le sommaire sur /docs.\n',
  );

  if (pathname === '/docs' || pathname === '/docs/') {
    const md = readPage(docsDir, 'index');
    if (md === null) return notFound(), true;
    send(res, req.method, 200, 'text/html; charset=utf-8', renderPage(docsDir, 'index', md));
    return true;
  }

  const raw = /^\/docs\/([a-z0-9-]+)\.md$/.exec(pathname);
  if (raw) {
    const md = readPage(docsDir, raw[1]);
    if (md === null) return notFound(), true;
    send(res, req.method, 200, 'text/markdown; charset=utf-8', md);
    return true;
  }

  const page = /^\/docs\/([a-z0-9-]+)\/?$/.exec(pathname);
  if (page) {
    const md = readPage(docsDir, page[1]);
    if (md === null) return notFound(), true;
    send(res, req.method, 200, 'text/html; charset=utf-8', renderPage(docsDir, page[1], md));
    return true;
  }

  // Tout le reste sous /docs/ (sous-dossiers, traversées, specs, adr…) : 404.
  notFound();
  return true;
}
