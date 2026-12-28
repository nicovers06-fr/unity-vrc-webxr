import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// 1 projet par room : chaque room porte SON projet complet (scène +
// scripts dans scene_json, Blueprint ID, prefabs du projet), totalement
// distinct du projet solo LOCAL (IndexedDB du navigateur, ADR-0037) et
// des autres rooms.
export const rooms = sqliteTable("rooms", {
  codeHash: text("code_hash").primaryKey(),
  sceneJson: text("scene_json").notNull(),
  blueprintId: text("blueprint_id").notNull().default(""),
  prefabsJson: text("prefabs_json").notNull().default("[]"),
  sceneVersion: integer("scene_version").notNull().default(1),
  updatedBy: text("updated_by").notNull().default(""),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const peers = sqliteTable("peers", {
  id: text("id").primaryKey(),
  roomHash: text("room_hash").notNull(),
  pseudo: text("pseudo").notNull(),
  color: text("color").notNull(),
  pos: text("pos").notNull().default("[0,1.6,4]"),
  yaw: real("yaw").notNull().default(0),
  mic: integer("mic").notNull().default(0),
  lastSeen: integer("last_seen").notNull(),
});

// Préférences relais/TURN/couleur du propriétaire + ancien solo serveur
// en attente de migration locale (scene_json/prefabs_json/blueprint_id,
// purgés après récupération, ADR-0037). Le projet solo courant n'est
// jamais écrit ici : il vit dans l'IndexedDB du navigateur. Une seule
// ligne : id = "main".
export const workspaceState = sqliteTable("workspace_state", {
  id: text("id").primaryKey(),
  sceneJson: text("scene_json").notNull().default(""),
  prefabsJson: text("prefabs_json").notNull().default("[]"),
  blueprintId: text("blueprint_id").notNull().default(""),
  // Colonne héritée, toujours "" : le pseudo ne vit que dans le
  // localStorage du navigateur de chacun, jamais côté serveur.
  pseudo: text("pseudo").notNull().default(""),
  color: text("color").notNull().default("#ff7a1a"),
  relayUrl: text("relay_url").notNull().default(""),
  turnUrl: text("turn_url").notNull().default(""),
  turnUser: text("turn_user").notNull().default(""),
  turnCred: text("turn_cred").notNull().default(""),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const signals = sqliteTable("signals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomHash: text("room_hash").notNull(),
  fromPeer: text("from_peer").notNull(),
  toPeer: text("to_peer").notNull(),
  payload: text("payload").notNull(),
  createdAt: integer("created_at").notNull(),
});
