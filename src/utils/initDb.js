/**
 * Bootstrap script — runs the SQL migration against the configured database.
 *   npm run db:init        -> run migration
 *   npm run db:reset       -> drop & recreate all chat tables, then migrate
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pool from '../config/db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const migrationPath = path.join(__dirname, '..', '..', 'migrations', 'init.sql');

const reset = process.argv.includes('--reset');

const dropSql = `
  DROP TABLE IF EXISTS messages      CASCADE;
  DROP TABLE IF EXISTS conversations CASCADE;
  DROP TABLE IF EXISTS users         CASCADE;
  DROP FUNCTION IF EXISTS set_updated_at() CASCADE;
`;

const run = async () => {
  try {
    console.log('🔌 Connecting to PostgreSQL…');
    if (reset) {
      console.log('⚠️  Dropping existing chat-app tables…');
      await pool.query(dropSql);
    }
    console.log('📜 Running migration…');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    await pool.query(sql);
    console.log('✅ Migration complete.');
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

run();
