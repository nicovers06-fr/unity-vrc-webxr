-- Migration PostgreSQL 0004 — miroir de
-- drizzle/0004_room_project_blueprint_prefabs.sql (SQLite, espace Muse).
-- 1 projet par room : la room porte le projet complet (scene_json existant
-- + blueprint_id + prefabs_json), distinct du projet solo de
-- workspace_state. Les rooms existantes gardent leur scène ; blueprint et
-- prefabs démarrent vides pour elles.

ALTER TABLE rooms ADD COLUMN blueprint_id TEXT NOT NULL DEFAULT '';
ALTER TABLE rooms ADD COLUMN prefabs_json TEXT NOT NULL DEFAULT '[]';
