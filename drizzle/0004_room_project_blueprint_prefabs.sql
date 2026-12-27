ALTER TABLE rooms ADD COLUMN blueprint_id TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN prefabs_json TEXT NOT NULL DEFAULT '[]';
