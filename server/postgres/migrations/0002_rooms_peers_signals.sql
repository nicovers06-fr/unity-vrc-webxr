-- Migration PostgreSQL 0002 — miroir de drizzle/0002_rooms_peers_signals.sql
-- (SQLite, espace Muse). Mêmes tables, mêmes colonnes, dialecte PostgreSQL :
-- INTEGER epoch-ms -> BIGINT, REAL -> DOUBLE PRECISION,
-- INTEGER PRIMARY KEY AUTOINCREMENT -> BIGSERIAL.
-- (Côté SQLite, 0002 supprime aussi entries/entry_details : rien à
-- supprimer ici, 0001 ne les a pas créées.)

CREATE TABLE rooms (
  code_hash     TEXT PRIMARY KEY,
  scene_json    TEXT NOT NULL,
  scene_version INTEGER NOT NULL DEFAULT 1,
  updated_by    TEXT NOT NULL DEFAULT '',
  created_at    BIGINT NOT NULL,
  updated_at    BIGINT NOT NULL
);

CREATE TABLE peers (
  id        TEXT PRIMARY KEY,
  room_hash TEXT NOT NULL,
  pseudo    TEXT NOT NULL,
  color     TEXT NOT NULL,
  pos       TEXT NOT NULL DEFAULT '[0,1.6,4]',
  yaw       DOUBLE PRECISION NOT NULL DEFAULT 0,
  mic       INTEGER NOT NULL DEFAULT 0,
  last_seen BIGINT NOT NULL
);
CREATE INDEX peers_room_hash_idx ON peers (room_hash);

CREATE TABLE signals (
  id         BIGSERIAL PRIMARY KEY,
  room_hash  TEXT NOT NULL,
  from_peer  TEXT NOT NULL,
  to_peer    TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX signals_room_to_idx ON signals (room_hash, to_peer, id);
