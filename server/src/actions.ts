// Plafond sceneJson/prefabsJson : 16 M caractères. Les gros projets sont
// compressés côté client (gzip+base64, préfixe gz1:, ADR-0036) et stockés
// tels quels (chaîne opaque) ; le plafond couvre aussi le clair des
// navigateurs sans CompressionStream. Miroir : server/standalone.mjs.
// Signalisation intégrée des rooms multi-joueurs : boîte aux lettres par room
// (join / heartbeat / poll / post-signal / leave) + projet de la room pour les
// arrivants tardifs. 1 projet par room : chaque room stocke SON projet complet
// (scène + scripts, Blueprint ID, prefabs), distinct du projet solo LOCAL
// (IndexedDB du navigateur, ADR-0037) et des autres rooms. Le serveur ne
// sauvegarde jamais le solo : l'envoi du projet local n'a lieu qu'à la
// création d'une room qui le copie comme projet de room. Le code de room
// n'est jamais stocké en clair (hash SHA-256) et transite dans le corps
// des requêtes, jamais dans une URL.
import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, eq, gt, lt } from "drizzle-orm";
import * as schema from "./schema";

const PEER_TTL_MS = 20_000;
const SIGNAL_TTL_MS = 5 * 60_000;
const MAX_PEERS = 8;

async function hashCode(code: string): Promise<string> {
  const data = new TextEncoder().encode(`vrchat-map-room:${code.trim().toUpperCase()}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function genCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const pick = (n: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => alphabet[b % alphabet.length]).join("");
  return `MAP-${pick(4)}-${pick(4)}`;
}

// Aucun pseudo dans les réponses : le client ne reçoit le pseudo de
// personne. Il est envoyé au serveur uniquement pour reconnaître le
// créateur synchronisé pendant la session (ligne peers, TTL), jamais
// rediffusé aux autres clients ni persisté comme préférence.
const peerShape = z.object({
  id: z.string(),
  color: z.string(),
  pos: z.array(z.number()),
  yaw: z.number(),
  mic: z.boolean(),
});

async function listPeers(ctx: Ctx, roomHash: string) {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  await db.delete(schema.peers).where(lt(schema.peers.lastSeen, now - PEER_TTL_MS));
  const rows = await db.select().from(schema.peers).where(eq(schema.peers.roomHash, roomHash));
  return rows.map((r) => {
    let pos: number[] = [0, 1.6, 4];
    try {
      const parsed: unknown = JSON.parse(r.pos);
      if (Array.isArray(parsed) && parsed.every((v) => typeof v === "number")) pos = parsed as number[];
    } catch { /* keep default */ }
    return { id: r.id, color: r.color, pos, yaw: r.yaw, mic: r.mic === 1 };
  });
}

async function requireRoom(ctx: Ctx, code: string) {
  const db = ctx.db<typeof schema>();
  const roomHash = await hashCode(code);
  const [room] = await db.select().from(schema.rooms).where(eq(schema.rooms.codeHash, roomHash));
  return { db, roomHash, room };
}

const joinFields = {
  pseudo: z.string().trim().min(1).max(24),
  peerId: z.string().min(4).max(64),
  color: z.string().max(16),
};

export const Actions = {
  createRoom: defineAction({
    description: "Crée une room protégée par un code généré, avec SON projet complet (scène, Blueprint ID, prefabs) distinct du projet solo, et y inscrit le joueur avec son pseudo.",
    request: z.object({
      ...joinFields,
      sceneJson: z.string().max(16_000_000),
      blueprintId: z.string().max(128).optional(),
      prefabsJson: z.string().max(16_000_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      code: z.string(),
      peers: z.array(peerShape),
      sceneJson: z.string(),
      blueprintId: z.string(),
      prefabsJson: z.string(),
      sceneVersion: z.number(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = genCode();
        const roomHash = await hashCode(code);
        const [existing] = await db.select().from(schema.rooms).where(eq(schema.rooms.codeHash, roomHash));
        if (existing) continue;
        await db.insert(schema.rooms).values({
          codeHash: roomHash, sceneJson: args.sceneJson,
          blueprintId: args.blueprintId ?? "", prefabsJson: args.prefabsJson ?? "[]",
          sceneVersion: 1, updatedBy: args.peerId, createdAt: now, updatedAt: now,
        });
        await db.insert(schema.peers).values({
          id: args.peerId, roomHash, pseudo: args.pseudo, color: args.color, lastSeen: now,
        }).onConflictDoUpdate({
          target: schema.peers.id,
          set: { roomHash, pseudo: args.pseudo, color: args.color, lastSeen: now },
        });
        return {
          ok: true, code, peers: await listPeers(ctx, roomHash), sceneJson: args.sceneJson,
          blueprintId: args.blueprintId ?? "", prefabsJson: args.prefabsJson ?? "[]",
          sceneVersion: 1, error: null,
        };
      }
      return { ok: false, code: "", peers: [], sceneJson: "", blueprintId: "", prefabsJson: "[]", sceneVersion: 0, error: "Impossible de générer un code libre, réessaie." };
    },
  }),

  joinRoom: defineAction({
    description: "Rejoint une room existante avec son code et un pseudo, et renvoie le projet complet de cette room (scène, Blueprint ID, prefabs).",
    request: z.object({ ...joinFields, code: z.string().trim().min(4).max(32) }),
    response: z.object({
      ok: z.boolean(),
      peers: z.array(peerShape),
      sceneJson: z.string(),
      blueprintId: z.string(),
      prefabsJson: z.string(),
      sceneVersion: z.number(),
      error: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const { db, roomHash, room } = await requireRoom(ctx, args.code);
      if (!room) return { ok: false, peers: [], sceneJson: "", blueprintId: "", prefabsJson: "[]", sceneVersion: 0, error: "Room introuvable : vérifie le code." };
      const current = await listPeers(ctx, roomHash);
      if (!current.some((p) => p.id === args.peerId) && current.length >= MAX_PEERS) {
        return { ok: false, peers: current, sceneJson: "", blueprintId: "", prefabsJson: "[]", sceneVersion: 0, error: `Room pleine (max ${MAX_PEERS} joueurs en mesh P2P).` };
      }
      const now = Date.now();
      await db.insert(schema.peers).values({
        id: args.peerId, roomHash, pseudo: args.pseudo, color: args.color, lastSeen: now,
      }).onConflictDoUpdate({
        target: schema.peers.id,
        set: { roomHash, pseudo: args.pseudo, color: args.color, lastSeen: now },
      });
      return {
        ok: true, peers: await listPeers(ctx, roomHash), sceneJson: room.sceneJson,
        blueprintId: room.blueprintId, prefabsJson: room.prefabsJson,
        sceneVersion: room.sceneVersion, error: null,
      };
    },
  }),

  heartbeat: defineAction({
    description: "Signale la présence et la position du joueur, renvoie la liste des joueurs de la room.",
    request: z.object({
      code: z.string().min(4).max(32),
      peerId: z.string().min(4).max(64),
      pos: z.array(z.number()).length(3),
      yaw: z.number(),
      mic: z.boolean(),
    }),
    response: z.object({ ok: z.boolean(), peers: z.array(peerShape), sceneVersion: z.number(), sceneUpdatedBy: z.string() }),
    async handler(ctx, args) {
      const { db, roomHash, room } = await requireRoom(ctx, args.code);
      if (!room) return { ok: false, peers: [], sceneVersion: 0, sceneUpdatedBy: "" };
      await db.update(schema.peers)
        .set({ pos: JSON.stringify(args.pos), yaw: args.yaw, mic: args.mic ? 1 : 0, lastSeen: Date.now() })
        .where(and(eq(schema.peers.id, args.peerId), eq(schema.peers.roomHash, roomHash)));
      return { ok: true, peers: await listPeers(ctx, roomHash), sceneVersion: room.sceneVersion, sceneUpdatedBy: room.updatedBy };
    },
  }),

  postSignal: defineAction({
    description: "Dépose un message de signalisation WebRTC (offer/answer/ICE) pour un autre joueur de la room.",
    request: z.object({
      code: z.string().min(4).max(32),
      fromPeer: z.string().min(4).max(64),
      toPeer: z.string().min(4).max(64),
      payload: z.string().max(120_000),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const { db, roomHash, room } = await requireRoom(ctx, args.code);
      if (!room) return { ok: false };
      const [sender] = await db.select().from(schema.peers)
        .where(and(eq(schema.peers.id, args.fromPeer), eq(schema.peers.roomHash, roomHash)));
      if (!sender) return { ok: false };
      await db.delete(schema.signals).where(lt(schema.signals.createdAt, Date.now() - SIGNAL_TTL_MS));
      await db.insert(schema.signals).values({
        roomHash, fromPeer: args.fromPeer, toPeer: args.toPeer, payload: args.payload, createdAt: Date.now(),
      });
      return { ok: true };
    },
  }),

  pollSignals: defineAction({
    description: "Récupère les messages de signalisation WebRTC adressés au joueur depuis un curseur donné.",
    request: z.object({
      code: z.string().min(4).max(32),
      peerId: z.string().min(4).max(64),
      afterId: z.number().int().min(0),
    }),
    response: z.object({
      ok: z.boolean(),
      signals: z.array(z.object({ id: z.number(), fromPeer: z.string(), payload: z.string() })),
      lastId: z.number(),
    }),
    async handler(ctx, args) {
      const { db, roomHash, room } = await requireRoom(ctx, args.code);
      if (!room) return { ok: false, signals: [], lastId: args.afterId };
      const rows = await db.select().from(schema.signals)
        .where(and(
          eq(schema.signals.roomHash, roomHash),
          eq(schema.signals.toPeer, args.peerId),
          gt(schema.signals.id, args.afterId),
        ))
        .orderBy(asc(schema.signals.id))
        .limit(100);
      return {
        ok: true,
        signals: rows.map((r) => ({ id: r.id, fromPeer: r.fromPeer, payload: r.payload })),
        lastId: rows.length ? (rows[rows.length - 1]?.id ?? args.afterId) : args.afterId,
      };
    },
  }),

  saveScene: defineAction({
    description: "Enregistre le projet complet de la room (scène, Blueprint ID, prefabs) pour les arrivants tardifs et la resynchronisation, sans toucher au projet solo ni aux autres rooms.",
    request: z.object({
      code: z.string().min(4).max(32),
      peerId: z.string().min(4).max(64),
      sceneJson: z.string().max(16_000_000),
      blueprintId: z.string().max(128).optional(),
      prefabsJson: z.string().max(16_000_000).optional(),
    }),
    response: z.object({ ok: z.boolean(), sceneVersion: z.number() }),
    async handler(ctx, args) {
      const { db, roomHash, room } = await requireRoom(ctx, args.code);
      if (!room) return { ok: false, sceneVersion: 0 };
      const [sender] = await db.select().from(schema.peers)
        .where(and(eq(schema.peers.id, args.peerId), eq(schema.peers.roomHash, roomHash)));
      if (!sender) return { ok: false, sceneVersion: room.sceneVersion };
      const version = room.sceneVersion + 1;
      await db.update(schema.rooms)
        .set({
          sceneJson: args.sceneJson,
          // Champs omis (ancien client) = valeurs de la room conservées.
          blueprintId: args.blueprintId ?? room.blueprintId,
          prefabsJson: args.prefabsJson ?? room.prefabsJson,
          sceneVersion: version, updatedBy: args.peerId, updatedAt: Date.now(),
        })
        .where(eq(schema.rooms.codeHash, roomHash));
      return { ok: true, sceneVersion: version };
    },
  }),

  getScene: defineAction({
    description: "Renvoie le projet complet actuel de la room (scène, Blueprint ID, prefabs).",
    request: z.object({ code: z.string().min(4).max(32), peerId: z.string().min(4).max(64) }),
    response: z.object({
      ok: z.boolean(), sceneJson: z.string(), blueprintId: z.string(),
      prefabsJson: z.string(), sceneVersion: z.number(),
    }),
    async handler(ctx, args) {
      const { db, roomHash, room } = await requireRoom(ctx, args.code);
      if (!room) return { ok: false, sceneJson: "", blueprintId: "", prefabsJson: "[]", sceneVersion: 0 };
      const [sender] = await db.select().from(schema.peers)
        .where(and(eq(schema.peers.id, args.peerId), eq(schema.peers.roomHash, roomHash)));
      if (!sender) return { ok: false, sceneJson: "", blueprintId: "", prefabsJson: "[]", sceneVersion: 0 };
      return {
        ok: true, sceneJson: room.sceneJson, blueprintId: room.blueprintId,
        prefabsJson: room.prefabsJson, sceneVersion: room.sceneVersion,
      };
    },
  }),

  // ---- Configuration serveur + migration de l'ancien solo ----
  // Le projet solo est 100 % local (IndexedDB du navigateur, ADR-0037) :
  // aucune action ne le sauvegarde côté serveur. workspace_state ne garde
  // que les préférences relais/TURN/couleur du propriétaire et, le temps
  // de la migration douce, l'ancien solo serveur : loadLegacySoloProject
  // le rend une fois au propriétaire (navigateur sans projet local), le
  // client l'écrit en local puis clearLegacySoloProject purge la copie.
  // Un invité ne reçoit jamais l'ancien solo ni les identifiants TURN ;
  // seule l'URL du relais (pas un secret, le code de room l'est) lui est
  // renvoyée pour rejoindre la même signalisation.
  loadServerConfig: defineAction({
    description: "Charge la configuration serveur (propriétaire/invité, standalone, couleur, relais, TURN — jamais le projet solo local ni le pseudo) depuis la base intégrée de l'espace.",
    request: z.object({}),
    response: z.object({
      isOwner: z.boolean(),
      // Vrai uniquement quand le client est servi par le serveur
      // auto-hébergé (server/standalone.mjs, front + back sur un seul
      // port) : l'éditeur utilise alors automatiquement le relais
      // WebSocket de la même origine (/relay). Dans l'espace Muse : false.
      standalone: z.boolean(),
      color: z.string(),
      relayUrl: z.string(),
      turnUrl: z.string(),
      turnUser: z.string(),
      turnCred: z.string(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const isOwner = ctx.viewer?.isOwner === true;
      const [row] = await db.select().from(schema.workspaceState).where(eq(schema.workspaceState.id, "main"));
      return {
        isOwner,
        standalone: false,
        color: isOwner ? (row?.color ?? "#ff7a1a") : "#ff7a1a",
        relayUrl: row?.relayUrl ?? "",
        turnUrl: isOwner ? (row?.turnUrl ?? "") : "",
        turnUser: isOwner ? (row?.turnUser ?? "") : "",
        turnCred: isOwner ? (row?.turnCred ?? "") : "",
      };
    },
  }),

  loadLegacySoloProject: defineAction({
    description: "Récupère une fois, pour le propriétaire uniquement, l'ancien projet solo serveur à migrer vers le stockage local du navigateur ; ensuite le solo ne transite plus par le serveur.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      isOwner: z.boolean(),
      hasProject: z.boolean(),
      sceneJson: z.string(),
      prefabsJson: z.string(),
      blueprintId: z.string(),
      error: z.string().nullable(),
    }),
    async handler(ctx) {
      const isOwner = ctx.viewer?.isOwner === true;
      if (!isOwner) {
        return {
          ok: false, isOwner: false, hasProject: false, sceneJson: "",
          prefabsJson: "[]", blueprintId: "",
          error: "Ancien projet solo réservé au propriétaire de l'espace.",
        };
      }
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.workspaceState).where(eq(schema.workspaceState.id, "main"));
      const sceneJson = row?.sceneJson ?? "";
      return {
        ok: true,
        isOwner: true,
        hasProject: sceneJson.length > 0,
        sceneJson,
        prefabsJson: row?.prefabsJson ?? "[]",
        blueprintId: row?.blueprintId ?? "",
        error: null,
      };
    },
  }),

  clearLegacySoloProject: defineAction({
    description: "Purge, pour le propriétaire uniquement, l'ancien projet solo serveur après sa migration réussie vers le stockage local du navigateur.",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx) {
      if (ctx.viewer?.isOwner !== true) {
        return { ok: false, error: "Purge de l'ancien projet solo réservée au propriétaire de l'espace." };
      }
      const db = ctx.db<typeof schema>();
      const set = { sceneJson: "", prefabsJson: "[]", blueprintId: "", updatedAt: Date.now() };
      await db.insert(schema.workspaceState).values({ id: "main", ...set })
        .onConflictDoUpdate({ target: schema.workspaceState.id, set });
      return { ok: true, error: null };
    },
  }),

  savePreferences: defineAction({
    description: "Sauvegarde les préférences relais du propriétaire (couleur d'avatar, URL du relais WebSocket, serveur TURN — jamais le projet solo local ni le pseudo, qui reste dans le localStorage du navigateur) dans la base intégrée de l'espace.",
    request: z.object({
      color: z.string().max(16),
      relayUrl: z.string().max(512),
      turnUrl: z.string().max(512),
      turnUser: z.string().max(256),
      turnCred: z.string().max(256),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      if (ctx.viewer?.isOwner !== true) {
        return { ok: false, error: "Préférences persistées réservées au propriétaire de l'espace." };
      }
      const db = ctx.db<typeof schema>();
      // pseudo: "" purge toute valeur héritée de l'ancien stockage partagé.
      const set = { ...args, pseudo: "", updatedAt: Date.now() };
      await db.insert(schema.workspaceState).values({ id: "main", ...set })
        .onConflictDoUpdate({ target: schema.workspaceState.id, set });
      return { ok: true, error: null };
    },
  }),

  leaveRoom: defineAction({
    description: "Retire le joueur de la room.",
    request: z.object({ code: z.string().min(4).max(32), peerId: z.string().min(4).max(64) }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const { db, roomHash } = await requireRoom(ctx, args.code);
      await db.delete(schema.peers).where(and(eq(schema.peers.id, args.peerId), eq(schema.peers.roomHash, roomHash)));
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
