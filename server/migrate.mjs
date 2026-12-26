// Migration PostgreSQL du serveur auto-hébergé.
//
//     node server/migrate.mjs            applique les migrations en attente
//     node server/migrate.mjs --dry-run  valide la configuration et liste
//                                        les migrations, sans se connecter
//
// DATABASE_URL vient de l'environnement, sinon du fichier .env à la racine
// du projet (chargé sans écraser l'environnement déjà défini). C'est le
// même code de migration que celui exécuté au démarrage de
// server/standalone.mjs : migrations de server/postgres/migrations/
// (0001, 0002, 0003… — miroir numéroté des migrations SQLite de drizzle/),
// chacune dans sa transaction, suivies dans la table _migrations.
// Réexécuter la commande est sans danger : seules les migrations non
// encore appliquées sont jouées.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadDotEnv } from './websocket-relay/relay.mjs';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(serverDir, '..');
export const DEFAULT_MIGRATIONS_DIR = path.join(serverDir, 'postgres', 'migrations');

export function listPostgresMigrations(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  return fs.readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort();
}

/**
 * Applique, sur un pool `pg` déjà ouvert, les migrations PostgreSQL qui ne
 * l'ont pas encore été. Renvoie le nombre de migrations appliquées.
 */
export async function runPostgresMigrations(pool, { migrationsDir = DEFAULT_MIGRATIONS_DIR, log = console.log } = {}) {
  const files = listPostgresMigrations(migrationsDir);
  await pool.query(`CREATE TABLE IF NOT EXISTS _migrations (
    id TEXT PRIMARY KEY, applied_at BIGINT NOT NULL)`);
  const { rows } = await pool.query('SELECT id FROM _migrations');
  const done = new Set(rows.map((row) => row.id));
  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO _migrations (id, applied_at) VALUES ($1, $2)', [file, Date.now()]);
      await client.query('COMMIT');
      applied += 1;
      log(`[migrations] migration PostgreSQL appliquée : ${file}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new Error(`migration ${file} échouée : ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      client.release();
    }
  }
  return applied;
}

/** Ouvre une connexion PostgreSQL, applique les migrations, referme. */
export async function migratePostgres(databaseUrl, options = {}) {
  let pg;
  try {
    pg = await import('pg');
  } catch {
    throw new Error('pilote PostgreSQL « pg » introuvable : lance « bun install » (ou « npm install ») à la racine du projet, puis réessaie.');
  }
  const pool = new pg.default.Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 10_000 });
  try {
    return await runPostgresMigrations(pool, options);
  } finally {
    await pool.end().catch(() => undefined);
  }
}

function sanitizeError(err, databaseUrl) {
  // Ne jamais journaliser le mot de passe de DATABASE_URL.
  let message = err instanceof Error ? err.message : String(err);
  if (databaseUrl) message = message.split(databaseUrl).join('postgres://…');
  message = message.replace(/postgres(?:ql)?:\/\/[^\s'"]+/g, 'postgres://…');
  return message.slice(0, 500);
}

async function main() {
  loadDotEnv(path.join(rootDir, '.env'));
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  const dryRun = process.argv.includes('--dry-run');
  const files = listPostgresMigrations();

  if (!databaseUrl) {
    console.error('[migrations] DATABASE_URL manquante : définis-la dans l\'environnement ou dans le fichier .env à la racine (voir .env.example).');
    process.exitCode = 1;
    return;
  }
  let parsed;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    console.error('[migrations] DATABASE_URL invalide : format attendu postgres://utilisateur:motdepasse@hote:5432/base.');
    process.exitCode = 1;
    return;
  }
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    console.error('[migrations] DATABASE_URL invalide : le protocole doit être postgres:// ou postgresql://.');
    process.exitCode = 1;
    return;
  }

  if (dryRun) {
    console.log(`[migrations] mode test (--dry-run) : DATABASE_URL présente et lisible, ${files.length} migration(s) PostgreSQL trouvée(s) : ${files.join(', ')}. Aucune connexion ouverte.`);
    return;
  }

  try {
    const applied = await migratePostgres(databaseUrl);
    console.log(`[migrations] PostgreSQL à jour : ${applied} migration(s) appliquée(s), ${files.length} au total.`);
  } catch (err) {
    console.error(`[migrations] échec : ${sanitizeError(err, databaseUrl)}`);
    process.exitCode = 1;
  }
}

const invokedAsScript = process.argv[1]
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedAsScript) await main();
