// Outils WebMCP de l'éditeur : tout ce qui se fait à la main dans l'UI
// (menus, Hierarchy, Inspector, Play, rooms, prefabs, export VRChat) est
// aussi exposé comme outil structuré qu'un agent peut découvrir et appeler
// via l'API WebMCP du navigateur (document.modelContext, repli
// navigator.modelContext — API expérimentale, draft W3C WebML CG).
//
// Sans l'API (navigateur normal), registerWebMcpTools ne fait rien d'autre
// qu'un log Console discret : l'éditeur fonctionne exactement comme avant.
//
// Chaque outil appelle les MÊMES fonctions que l'UI manuelle (voir App.tsx) :
// undo/redo, diffusion multi-joueurs, sauvegarde workspace et validations
// VRChat s'appliquent donc à l'identique. Les annotations sont honnêtes :
// readOnly pour les lectures, consequential pour les actions destructrices
// ou externes (suppression, nouveau projet, room, export, micro, VR).

export interface WebMcpToolResult {
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

export interface WebMcpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnly?: boolean; consequential?: boolean };
  execute: (args: Record<string, unknown>) => Promise<WebMcpToolResult> | WebMcpToolResult;
}

export interface WebMcpToolInfo {
  name: string;
  description: string;
  readOnly: boolean;
  consequential: boolean;
}

export interface WebMcpStatus {
  available: boolean;
  registered: number;
  failed: string[];
  tools: WebMcpToolInfo[];
}

interface ModelContextLike {
  registerTool: (tool: WebMcpTool) => Promise<unknown> | unknown;
}

function modelContext(): ModelContextLike | null {
  try {
    const doc = document as unknown as { modelContext?: unknown };
    const nav = navigator as unknown as { modelContext?: unknown };
    const mc = (doc.modelContext ?? nav.modelContext) as ModelContextLike | undefined;
    return mc && typeof mc.registerTool === "function" ? mc : null;
  } catch {
    return null;
  }
}

// Résultat structuré : JSON lisible par l'agent appelant, toujours en texte
// (le format content de WebMCP), jamais d'exception brute illisible.
export function toolOk(data: unknown): WebMcpToolResult {
  return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...(data as object) }, null, 2) }] };
}

export function toolError(message: string): WebMcpToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify({ ok: false, error: message }, null, 2) }],
    isError: true,
  };
}

// Enveloppe chaque execute : erreurs françaises exploitables, et fermeture
// de l'écran d'accueil dès qu'un outil modifie quelque chose (l'agent pilote,
// l'utilisateur voit le résultat dans l'éditeur, pas derrière l'overlay).
export function wrapTool(
  tool: WebMcpTool,
  onMutate: () => void,
  // Garde optionnelle (mode téléphone spectateur) : renvoie un message
  // d'erreur français si l'outil est refusé dans le contexte courant.
  guard?: (tool: WebMcpTool) => string | null,
): WebMcpTool {
  return {
    ...tool,
    execute: async (args) => {
      try {
        const blocked = guard?.(tool);
        if (blocked) return toolError(blocked);
        if (!tool.annotations?.readOnly) onMutate();
        return await tool.execute(args ?? {});
      } catch (err) {
        return toolError(err instanceof Error ? err.message : `Échec de l'outil ${tool.name} : ${String(err)}`);
      }
    },
  };
}

export async function registerWebMcpTools(
  tools: WebMcpTool[],
  log: (text: string, type?: "log" | "warning" | "error") => void,
): Promise<WebMcpStatus> {
  const infos: WebMcpToolInfo[] = tools.map((t) => ({
    name: t.name,
    description: t.description,
    readOnly: t.annotations?.readOnly === true,
    consequential: t.annotations?.consequential === true,
  }));
  const mc = modelContext();
  if (!mc) {
    log(
      `WebMCP indisponible dans ce navigateur : les ${tools.length} outils de l'éditeur (Help > Outils WebMCP) `
      + "ne sont pas exposés. L'édition manuelle fonctionne normalement ; un navigateur compatible WebMCP "
      + "(Chrome avec le flag WebMCP) permettra à un agent de piloter l'éditeur.",
    );
    return { available: false, registered: 0, failed: [], tools: infos };
  }
  const failed: string[] = [];
  for (const tool of tools) {
    try {
      // Format d'enregistrement prouvé sur Chrome WebMCP (2026-12-26) :
      // les annotations se déclarent en readOnlyHint / consequentialHint,
      // et ressortent en readOnly / consequential côté découverte CDP.
      const r = mc.registerTool({
        ...tool,
        annotations: {
          readOnlyHint: tool.annotations?.readOnly === true,
          consequentialHint: tool.annotations?.consequential === true,
        } as WebMcpTool["annotations"],
      });
      if (r && typeof (r as Promise<unknown>).then === "function") await r;
    } catch (err) {
      failed.push(tool.name);
      log(`WebMCP : enregistrement de l'outil ${tool.name} refusé (${err instanceof Error ? err.message : String(err)}).`, "warning");
    }
  }
  const registered = tools.length - failed.length;
  log(
    `WebMCP disponible : ${registered}/${tools.length} outils enregistrés`
    + (failed.length ? ` (échecs : ${failed.join(", ")})` : "")
    + " — un agent peut maintenant faire tout ce qui se fait à la main dans l'éditeur (liste dans Help > Outils WebMCP).",
  );
  return { available: true, registered, failed, tools: infos };
}
