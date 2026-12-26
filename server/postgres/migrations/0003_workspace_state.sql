-- Migration PostgreSQL 0003 — miroir de drizzle/0003_workspace_state.sql
-- (SQLite, espace Muse). Même table, mêmes colonnes, dialecte PostgreSQL.

CREATE TABLE workspace_state (
  id            TEXT PRIMARY KEY,
  scene_json    TEXT NOT NULL DEFAULT '',
  prefabs_json  TEXT NOT NULL DEFAULT '[]',
  blueprint_id  TEXT NOT NULL DEFAULT '',
  pseudo        TEXT NOT NULL DEFAULT '',
  color         TEXT NOT NULL DEFAULT '#ff7a1a',
  relay_url     TEXT NOT NULL DEFAULT '',
  turn_url      TEXT NOT NULL DEFAULT '',
  turn_user     TEXT NOT NULL DEFAULT '',
  turn_cred     TEXT NOT NULL DEFAULT '',
  updated_at    BIGINT NOT NULL DEFAULT 0
);
