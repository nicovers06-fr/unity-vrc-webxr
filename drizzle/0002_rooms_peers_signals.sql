DROP TABLE entries;
--> statement-breakpoint
DROP TABLE entry_details;
--> statement-breakpoint
CREATE TABLE rooms (
  code_hash TEXT PRIMARY KEY,
  scene_json TEXT NOT NULL,
  scene_version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE peers (
  id TEXT PRIMARY KEY,
  room_hash TEXT NOT NULL,
  pseudo TEXT NOT NULL,
  color TEXT NOT NULL,
  pos TEXT NOT NULL DEFAULT '[0,1.6,4]',
  yaw REAL NOT NULL DEFAULT 0,
  mic INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_hash TEXT NOT NULL,
  from_peer TEXT NOT NULL,
  to_peer TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
