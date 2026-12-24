import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { spawnSync } from 'child_process';

const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, '..', 'database', 'bot.db');

let db = null;

function isNativeBindingError(error) {
  const pesan = String(error?.message ?? error);
  return (
    /could not locate the bindings file/i.test(pesan) ||
    /NODE_MODULE_VERSION/i.test(pesan) ||
    /invalid ELF header|wrong ELF class|not a valid Win32 application/i.test(pesan)
  );
}

function bersihkanCacheDriver() {
  for (const kunci of Object.keys(require.cache)) {
    if (kunci.includes('better-sqlite3') || kunci.includes(`${path.sep}bindings${path.sep}`)) {
      delete require.cache[kunci];
    }
  }
}

function openSqlite(dbPath) {
  try {
    const Database = require('better-sqlite3');
    return new Database(dbPath);
  } catch (error) {
    if (!isNativeBindingError(error)) throw error;

    console.warn('[!] Binary native better-sqlite3 tidak cocok/tidak ada.');
    console.warn(`[!] Penyebab: ${String(error.message).split('\n')[0]}`);
    console.warn('[~] Mencoba memperbaiki otomatis: npm rebuild better-sqlite3 ...');

    const hasil = spawnSync('npm', ['rebuild', 'better-sqlite3'], {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..'),
      shell: process.platform === 'win32',
    });

    if (hasil.error) {
      console.warn(`[!] Gagal menjalankan npm: ${hasil.error.message}`);
    }

    try {
      bersihkanCacheDriver();
      const Database = require('better-sqlite3');
      const koneksi = new Database(dbPath);
      console.log('[✔] better-sqlite3 berhasil diperbaiki otomatis.');
      return koneksi;
    } catch (gagal) {
      throw new Error(
        [
          'better-sqlite3 tidak bisa dimuat dan perbaikan otomatis gagal.',
          '',
          `Node yang dipakai : ${process.version} (${process.platform}/${process.arch})`,
          `Pesan asli        : ${String(gagal.message).split('\n')[0]}`,
          '',
          'Langkah perbaikan manual, coba berurutan:',
          '  1) npm rebuild better-sqlite3',
          '  2) rm -rf node_modules && npm install       (JANGAN pakai --ignore-scripts)',
          '  3) npm install better-sqlite3 --build-from-source',
          '',
          'Catatan penting:',
          '  - JANGAN meng-upload folder node_modules dari komputer lain.',
          '    Binary native hanya cocok untuk OS, arsitektur, dan versi Node',
          '    tempat ia dibuat. Upload kodenya saja, lalu npm install di panel.',
          '  - Pastikan versi Node saat install SAMA dengan saat menjalankan bot.',
        ].join('\n'),
      );
    }
  }
}

function initDatabase() {
  if (db) return db;

  db = openSqlite(DB_PATH);

  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = FULL');
  db.pragma('cache_size = -64000');
  db.pragma('foreign_keys = ON');
  db.pragma('temp_store = MEMORY');
  db.pragma('wal_autocheckpoint = 100');

  const accGroupsBaru = !db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'acc_groups'")
    .get();

  createTables();
  migrateSchema();

  if (accGroupsBaru) {
    const hasil = db
      .prepare(
        `INSERT OR IGNORE INTO acc_groups (id, added_by, created_at)
         SELECT id, 'sewa', datetime('now') FROM sewa WHERE id LIKE '%@g.us'`,
      )
      .run();
    if (hasil.changes > 0) {
      console.log(`[✔] ${hasil.changes} grup sewa otomatis diaktifkan (.acc)`);
    }
  }

  console.log('[✔] SQLite database initialized (WAL mode)');
  return db;
}

function migrateSchema() {
  const columns = db
    .prepare('PRAGMA table_info(users)')
    .all()
    .map((c) => c.name);
  if (!columns.includes('birthday')) {
    db.exec('ALTER TABLE users ADD COLUMN birthday TEXT DEFAULT NULL');
  }
  if (!columns.includes('birth_year')) {
    db.exec('ALTER TABLE users ADD COLUMN birth_year INTEGER DEFAULT NULL');
  }
  if (!columns.includes('last_birthday_wish')) {
    db.exec('ALTER TABLE users ADD COLUMN last_birthday_wish INTEGER DEFAULT NULL');
  }
  if (!columns.includes('last_claim')) {
    db.exec('ALTER TABLE users ADD COLUMN last_claim INTEGER DEFAULT NULL');
  }

  const jadibotColumns = db
    .prepare('PRAGMA table_info(jadibot)')
    .all()
    .map((c) => c.name);
  if (!jadibotColumns.includes('expired_at')) {
    db.exec('ALTER TABLE jadibot ADD COLUMN expired_at INTEGER DEFAULT NULL');
  }

  const alarmColumns = db
    .prepare('PRAGMA table_info(alarms)')
    .all()
    .map((c) => c.name);
  if (!alarmColumns.includes('days')) {
    db.exec("ALTER TABLE alarms ADD COLUMN days TEXT DEFAULT ''");
  }
}

function createTables() {
  db.exec(`
    -- Tabel Users
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE,
      aliases TEXT DEFAULT '[]',
      money INTEGER DEFAULT 0,
      limit_count INTEGER DEFAULT 0,
      level_cache INTEGER DEFAULT 0,
      level INTEGER DEFAULT 1,
      role TEXT DEFAULT 'user',
      achievement TEXT DEFAULT 'gamers',
      status TEXT DEFAULT 'active',
      premium TEXT DEFAULT NULL,
      afk TEXT DEFAULT '{"lastchat":0,"alasan":null}',
      birthday TEXT DEFAULT NULL,
      birth_year INTEGER DEFAULT NULL,
      last_birthday_wish INTEGER DEFAULT NULL,
      last_claim INTEGER DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel Owners
    CREATE TABLE IF NOT EXISTS owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number TEXT UNIQUE NOT NULL
    );

    -- Tabel RPG Profiles
    CREATE TABLE IF NOT EXISTS rpg_profiles (
      user_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      hp INTEGER DEFAULT 100,
      max_hp INTEGER DEFAULT 100,
      stamina INTEGER DEFAULT 100,
      exp INTEGER DEFAULT 0,
      level INTEGER DEFAULT 1,
      wood INTEGER DEFAULT 0,
      stone INTEGER DEFAULT 0,
      iron INTEGER DEFAULT 0,
      gold INTEGER DEFAULT 0,
      diamond INTEGER DEFAULT 0,
      crystal INTEGER DEFAULT 0,
      potion INTEGER DEFAULT 2,
      meat INTEGER DEFAULT 0,
      house TEXT DEFAULT 'Belum punya',
      last_adventure INTEGER DEFAULT 0,
      last_mining INTEGER DEFAULT 0,
      last_hunt INTEGER DEFAULT 0,
      created_at INTEGER DEFAULT (strftime('%s', 'now'))
    );

    -- Tabel Groups
    CREATE TABLE IF NOT EXISTS groups_data (
      id TEXT PRIMARY KEY,
      fitur TEXT DEFAULT '{}',
      user_block TEXT DEFAULT '[]',
      fitur_block TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel Badwords
    CREATE TABLE IF NOT EXISTS badwords (
      id TEXT PRIMARY KEY,
      data TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel Sewa
    CREATE TABLE IF NOT EXISTS sewa (
      id TEXT PRIMARY KEY,
      data TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel user yang sedang di-silent (.silent): pesannya dihapus bot
    CREATE TABLE IF NOT EXISTS silent (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,        -- nomor/LID tanpa suffix, untuk pencocokan
      until INTEGER,                -- timestamp ms; 0 = selamanya
      reason TEXT,
      created_by TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, user_id)
    );

    -- Tabel grup yang diaktifkan owner lewat .acc (bot diam di grup lain)
    CREATE TABLE IF NOT EXISTS acc_groups (
      id TEXT PRIMARY KEY,
      added_by TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel Jadibot
    CREATE TABLE IF NOT EXISTS jadibot (
      number TEXT PRIMARY KEY,
      status TEXT DEFAULT 'inactive',
      expired_at INTEGER DEFAULT NULL
    );

    -- Tabel List (keyword per group)
    CREATE TABLE IF NOT EXISTS list (
      id TEXT PRIMARY KEY,
      data TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel SLR (Slow Response)
    CREATE TABLE IF NOT EXISTS slr (
      id TEXT PRIMARY KEY,
      status INTEGER DEFAULT 0,
      message TEXT DEFAULT ''
    );

    -- Tabel Total Chat
    CREATE TABLE IF NOT EXISTS totalchat (
      group_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      count INTEGER DEFAULT 0,
      created_at TEXT DEFAULT '',
      PRIMARY KEY (group_id, user_id)
    );

    -- Tabel Absen
    CREATE TABLE IF NOT EXISTS absen (
      id TEXT PRIMARY KEY,
      data TEXT DEFAULT '{}',
      created_at TEXT DEFAULT '',
      updated_at TEXT DEFAULT ''
    );

    -- Tabel Participants (group settings: welcome, left, dll)
    CREATE TABLE IF NOT EXISTS participants (
      id TEXT PRIMARY KEY,
      data TEXT DEFAULT '{}'
    );

    -- Tabel Alarm (pesan terjadwal per grup)
    CREATE TABLE IF NOT EXISTS alarms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL,
      name TEXT NOT NULL,
      message TEXT NOT NULL,
      time TEXT NOT NULL,
      tag TEXT DEFAULT 'none',
      days TEXT DEFAULT '',
      created_by TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Tabel Media Files
    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY,
      data TEXT DEFAULT '{}'
    );

    -- Index untuk performa
    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
    CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    CREATE INDEX IF NOT EXISTS idx_users_updated_at ON users(updated_at);
    CREATE INDEX IF NOT EXISTS idx_totalchat_group ON totalchat(group_id);
    -- Nama alarm unik per grup: .addalarm dengan nama yang sama = memperbarui
    CREATE UNIQUE INDEX IF NOT EXISTS idx_alarms_group_name ON alarms(group_id, name);

    -- Ulang tahun PER GRUP (.ultah / .listultah / .resetultah). Satu orang bisa
    -- terdaftar di beberapa grup secara terpisah; grup satu tidak memengaruhi
    -- grup lain. user_num / phone_num = nomor telanjang (LID / nomor HP).
    CREATE TABLE IF NOT EXISTS group_birthdays (
      group_id TEXT NOT NULL,
      user_num TEXT NOT NULL,
      phone_num TEXT DEFAULT NULL,
      birthday TEXT NOT NULL,
      birth_year INTEGER DEFAULT NULL,
      last_wish TEXT DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, user_num)
    );
    CREATE INDEX IF NOT EXISTS idx_group_birthdays_phone ON group_birthdays(group_id, phone_num);

    -- Grup yang data ulang tahun lamanya (global, di tabel users) sudah
    -- dipindahkan ke group_birthdays — dipindahkan sekali saja per grup.
    CREATE TABLE IF NOT EXISTS group_birthdays_migrated (
      group_id TEXT PRIMARY KEY,
      migrated_at TEXT DEFAULT (datetime('now'))
    );

    -- Pengaturan dinamis bot (typemenu, typereply, autoread, autobio, dll)
    CREATE TABLE IF NOT EXISTS bot_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Sticker command binding (.setcmd / .delcmd / .lockcmd / .listcmd)
    CREATE TABLE IF NOT EXISTS sticker_cmds (
      hash TEXT PRIMARY KEY,
      command_text TEXT NOT NULL,
      creator TEXT DEFAULT '',
      locked INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    -- Statistik pemakaian command (.dashboard / .statcmd)
    CREATE TABLE IF NOT EXISTS command_stats (
      command TEXT PRIMARY KEY,
      hits INTEGER DEFAULT 0,
      last_used TEXT DEFAULT (datetime('now'))
    );

    -- Multi-provider API registry (.addprovider / .delprovider / .listprovider)
    CREATE TABLE IF NOT EXISTS api_providers (
      name TEXT PRIMARY KEY,
      base_url TEXT NOT NULL,
      api_key TEXT DEFAULT '',
      key_param TEXT DEFAULT 'apikey',
      enabled INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Mapping endpoint per fitur (.setendpoint / .listendpoint)
    CREATE TABLE IF NOT EXISTS feature_endpoints (
      feature TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      path TEXT NOT NULL,
      method TEXT DEFAULT 'GET',
      param_map TEXT DEFAULT '',
      response_type TEXT DEFAULT 'auto',
      result_path TEXT DEFAULT '',
      updated_at TEXT DEFAULT (datetime('now'))
    );

    -- Custom dynamic endpoint command (.addendpoint / .delendpoint)
    CREATE TABLE IF NOT EXISTS custom_endpoints (
      command TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      path TEXT NOT NULL,
      method TEXT DEFAULT 'GET',
      param_name TEXT DEFAULT 'q',
      response_type TEXT DEFAULT 'auto',
      result_path TEXT DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
  `);
}

function getSetting(key, fallback = null) {
  const row = getDb().prepare('SELECT value FROM bot_settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

function setSetting(key, value) {
  getDb()
    .prepare(
      `INSERT INTO bot_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    )
    .run(String(key), String(value));
}

function setStickerCmd(hash, commandText, creator = '') {
  const existing = getDb().prepare('SELECT locked FROM sticker_cmds WHERE hash = ?').get(hash);
  if (existing && existing.locked) return false;
  getDb()
    .prepare(
      `INSERT INTO sticker_cmds (hash, command_text, creator, locked, created_at)
       VALUES (?, ?, ?, 0, datetime('now'))
       ON CONFLICT(hash) DO UPDATE SET command_text = excluded.command_text, creator = excluded.creator`
    )
    .run(hash, commandText, creator);
  return true;
}

function delStickerCmd(hash) {
  const info = getDb().prepare('DELETE FROM sticker_cmds WHERE hash = ?').run(hash);
  return info.changes > 0;
}

function lockStickerCmd(hash, locked) {
  const info = getDb()
    .prepare('UPDATE sticker_cmds SET locked = ? WHERE hash = ?')
    .run(locked ? 1 : 0, hash);
  return info.changes > 0;
}

function getStickerCmd(hash) {
  return getDb().prepare('SELECT command_text, creator, locked FROM sticker_cmds WHERE hash = ?').get(hash) || null;
}

function listStickerCmds() {
  return getDb()
    .prepare('SELECT hash, command_text, creator, locked FROM sticker_cmds ORDER BY created_at DESC')
    .all();
}

function incrementCommandHit(command) {
  if (!command) return;
  getDb()
    .prepare(
      `INSERT INTO command_stats (command, hits, last_used)
       VALUES (?, 1, datetime('now'))
       ON CONFLICT(command) DO UPDATE SET hits = hits + 1, last_used = datetime('now')`
    )
    .run(String(command).toLowerCase());
}

function topCommandHits(limit = 15) {
  return getDb()
    .prepare('SELECT command, hits, last_used FROM command_stats ORDER BY hits DESC LIMIT ?')
    .all(limit);
}

function upsertProvider(name, baseUrl, apiKey = '', keyParam = 'apikey', enabled = 1) {
  const cleanName = String(name).trim().toLowerCase();
  const cleanUrl = String(baseUrl).trim().replace(/\/+$/, '');
  getDb()
    .prepare(
      `INSERT INTO api_providers (name, base_url, api_key, key_param, enabled, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(name) DO UPDATE SET
         base_url = excluded.base_url,
         api_key = excluded.api_key,
         key_param = excluded.key_param,
         enabled = excluded.enabled,
         updated_at = datetime('now')`
    )
    .run(cleanName, cleanUrl, String(apiKey || ''), String(keyParam || 'apikey'), enabled ? 1 : 0);
}

function deleteProvider(name) {
  const info = getDb().prepare('DELETE FROM api_providers WHERE name = ?').run(String(name).trim().toLowerCase());
  return info.changes > 0;
}

function getProvider(name) {
  return getDb().prepare('SELECT * FROM api_providers WHERE name = ?').get(String(name).trim().toLowerCase()) || null;
}

function listProviders() {
  return getDb().prepare('SELECT * FROM api_providers ORDER BY name ASC').all();
}

function upsertFeatureEndpoint(feature, provider, endpointPath, { method = 'GET', paramMap = '', responseType = 'auto', resultPath = '' } = {}) {
  const cleanFeature = String(feature).trim().toLowerCase();
  const cleanProvider = String(provider).trim().toLowerCase();
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  getDb()
    .prepare(
      `INSERT INTO feature_endpoints (feature, provider, path, method, param_map, response_type, result_path, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(feature) DO UPDATE SET
         provider = excluded.provider,
         path = excluded.path,
         method = excluded.method,
         param_map = excluded.param_map,
         response_type = excluded.response_type,
         result_path = excluded.result_path,
         updated_at = datetime('now')`
    )
    .run(cleanFeature, cleanProvider, cleanPath, String(method).toUpperCase(), String(paramMap || ''), String(responseType || 'auto'), String(resultPath || ''));
}

function getFeatureEndpoint(feature) {
  return getDb().prepare('SELECT * FROM feature_endpoints WHERE feature = ?').get(String(feature).trim().toLowerCase()) || null;
}

function listFeatureEndpoints() {
  return getDb().prepare('SELECT * FROM feature_endpoints ORDER BY feature ASC').all();
}

function upsertCustomEndpoint(command, provider, endpointPath, { method = 'GET', paramName = 'q', responseType = 'auto', resultPath = '' } = {}) {
  const cleanCmd = String(command).trim().toLowerCase();
  const cleanProvider = String(provider).trim().toLowerCase();
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  getDb()
    .prepare(
      `INSERT INTO custom_endpoints (command, provider, path, method, param_name, response_type, result_path, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(command) DO UPDATE SET
         provider = excluded.provider,
         path = excluded.path,
         method = excluded.method,
         param_name = excluded.param_name,
         response_type = excluded.response_type,
         result_path = excluded.result_path`
    )
    .run(cleanCmd, cleanProvider, cleanPath, String(method).toUpperCase(), String(paramName || 'q'), String(responseType || 'auto'), String(resultPath || ''));
}

function deleteCustomEndpoint(command) {
  const info = getDb().prepare('DELETE FROM custom_endpoints WHERE command = ?').run(String(command).trim().toLowerCase());
  return info.changes > 0;
}

function getCustomEndpoint(command) {
  return getDb().prepare('SELECT * FROM custom_endpoints WHERE command = ?').get(String(command).trim().toLowerCase()) || null;
}

function listCustomEndpoints() {
  return getDb().prepare('SELECT * FROM custom_endpoints ORDER BY command ASC').all();
}

function getDb() {
  if (!db) {
    initDatabase();
  }
  return db;
}

function closeDatabase() {
  if (db) {
    try {

      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch (e) {

    }
    db.close();
    db = null;
    console.log('[✔] SQLite database closed (WAL checkpointed)');
  }
}

async function backupDatabase(destPath) {
  await getDb().backup(destPath);

  const Database = require('better-sqlite3');
  const salinan = new Database(destPath);
  try {
    salinan.pragma('journal_mode = DELETE');
    const hasil = salinan.pragma('quick_check', { simple: true });
    if (hasil !== 'ok') {
      throw new Error(`Salinan database tidak lolos pemeriksaan: ${hasil}`);
    }
  } finally {
    salinan.close();
  }

  return destPath;
}

function runTransaction(fn) {
  const transaction = getDb().transaction(fn);
  return transaction();
}

function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function toJson(obj) {
  return JSON.stringify(obj);
}

process.on('exit', () => {
  closeDatabase();
});

process.on('SIGINT', () => {
  closeDatabase();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('[⚠] SIGTERM received, closing database safely...');
  closeDatabase();
  process.exit(0);
});

export {
  initDatabase,
  getDb,
  closeDatabase,
  backupDatabase,
  runTransaction,
  safeJsonParse,
  toJson,
  getSetting,
  setSetting,
  setStickerCmd,
  delStickerCmd,
  lockStickerCmd,
  getStickerCmd,
  listStickerCmds,
  incrementCommandHit,
  topCommandHits,
  upsertProvider,
  deleteProvider,
  getProvider,
  listProviders,
  upsertFeatureEndpoint,
  getFeatureEndpoint,
  listFeatureEndpoints,
  upsertCustomEndpoint,
  deleteCustomEndpoint,
  getCustomEndpoint,
  listCustomEndpoints,
};
