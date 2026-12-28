// Scalaires YAML façon Unity (ADR-0044) — source unique.
//
// Unity sérialise les chaînes non ASCII en scalaire double-quoté avec
// échappements hexadécimaux : productName: "Portfolio XR - Vall\xE9e
// alpine", m_Name: "Pancarte \xE0 l'entr\xE9e", m_text: "Ligne 1\n
// Ligne 2". Relire ces valeurs brutes (juste retirer les guillemets,
// puis laisser cleanProjectName remplacer l'antislash par un espace)
// donnait « Vall xE9e » dans le titre du projet (capture Nicolas,
// vallée alpine, 2026-12-28). Même trou sur les noms d'objets, les
// textes TMP/UI, les valeurs de modifications de prefab et les noms
// de la table fileID des .meta.
//
// decodeUnityYamlScalar : double-quoté (échappements YAML \xXX,
// \uXXXX, \UXXXXXXXX, \n, \t, \", \\…), simple-quoté ('' = '), ou
// plain (tel quel, commentaire « # » final retiré seulement hors
// guillemets quand il est précédé d'un espace, comme YAML).
// encodeUnityYamlScalar : plain si sûr et ASCII, sinon double-quoté
// échappé comme Unity (\xXX sous U+0100, \uXXXX au-delà) — l'export
// .unity/.prefab/.mat se relit donc à l'identique dans Unity et ici.
//
// Module pur, testé par client/test-import-placement.ts.

const YAML_ESCAPES: Record<string, string> = {
  "0": "\0", a: "\x07", b: "\b", t: "\t", "\t": "\t", n: "\n",
  v: "\x0b", f: "\f", r: "\r", e: "\x1b", " ": " ", '"': '"',
  "/": "/", "\\": "\\", N: "\x85", _: "\xa0",
};

/** Décode un scalaire YAML Unity (valeur après « champ: »). */
export function decodeUnityYamlScalar(raw: string): string {
  const value = raw.trim();
  if (value.startsWith('"')) {
    // Double-quoté : on lit jusqu'au guillemet fermant non échappé ;
    // un éventuel commentaire après est ignoré.
    let out = "";
    for (let i = 1; i < value.length; i++) {
      const ch = value[i] ?? "";
      if (ch === '"') break;
      if (ch !== "\\") { out += ch; continue; }
      const esc = value[i + 1] ?? "";
      if (esc === "x" || esc === "u" || esc === "U") {
        const digits = esc === "x" ? 2 : esc === "u" ? 4 : 8;
        const hex = value.slice(i + 2, i + 2 + digits);
        if (/^[0-9a-fA-F]+$/.test(hex) && hex.length === digits) {
          out += String.fromCodePoint(parseInt(hex, 16));
          i += 1 + digits;
          continue;
        }
        // Échappement tronqué/invalide : gardé tel quel, jamais perdu.
        out += `\\${esc}`;
        i += 1;
        continue;
      }
      const decoded = YAML_ESCAPES[esc];
      if (decoded !== undefined) {
        out += decoded;
        i += 1;
      } else {
        // Échappement inconnu : l'antislash est conservé (chemin
        // Windows écrit sans doubler, par exemple).
        out += ch;
      }
    }
    return out;
  }
  if (value.startsWith("'") && value.length >= 2) {
    // Simple-quoté YAML : '' = apostrophe littérale, un ' seul ferme.
    let out = "";
    for (let i = 1; i < value.length; i++) {
      const ch = value[i] ?? "";
      if (ch === "'") {
        if (value[i + 1] === "'") { out += "'"; i++; continue; }
        break;
      }
      out += ch;
    }
    return out;
  }
  // Plain : un commentaire YAML commence par « # » précédé d'un espace.
  const comment = value.search(/\s#/);
  return (comment >= 0 ? value.slice(0, comment) : value).trim();
}

/**
 * Encode une chaîne en scalaire YAML comme Unity : plain quand c'est
 * sûr (ASCII imprimable sans caractère spécial de tête), sinon
 * double-quoté avec échappements \xXX / \uXXXX.
 */
export function encodeUnityYamlScalar(value: string): string {
  const plainSafe = value.length > 0
    && /^[\x20-\x7e]+$/.test(value)
    && !/^[-?:,[\]{}#&*!|>'"%@`]/.test(value)
    && !/:(\s|$)/.test(value)
    && !/\s#/.test(value)
    && value === value.trim()
    && !/^(true|false|null|~|[-+]?\d[\d.]*([eE][-+]?\d+)?)$/i.test(value);
  if (plainSafe) return value;
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (code >= 0x20 && code < 0x7f) out += ch;
    else if (code < 0x100) out += `\\x${code.toString(16).toUpperCase().padStart(2, "0")}`;
    else if (code < 0x10000) out += `\\u${code.toString(16).toUpperCase().padStart(4, "0")}`;
    else out += `\\U${code.toString(16).toUpperCase().padStart(8, "0")}`;
  }
  return `${out}"`;
}
