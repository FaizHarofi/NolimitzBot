/**
 * database.js - Abstraction Layer untuk SQLite
 *
 * Layer ini mengelola koneksi SQLite, schema, dan helper functions.
 * Menggunakan better-sqlite3 (synchronous, high-performance).
 *
 * Semua operasi database melewati layer ini untuk memudahkan maintenance.
 */

import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { spawnSync } from 'child_process';

const require = createRequire(import.meta.url);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DB_PATH = path.join(__dirname, '..', 'database', 'bot.db');

let db = null;

/**
 * Kenali kegagalan yang disebabkan binary native better-sqlite3, bukan bug kode.
 *
 * Tiga bentuk yang sering muncul di panel (Pterodactyl dan sejenisnya):
 *  - "Could not locate the bindings file"  -> file .node tidak pernah dibuat,
 *    biasanya karena `npm install` dijalankan dengan --ignore-scripts sehingga
 *    script `install` (prebuild-install) tidak pernah jalan.
 *  - "NODE_MODULE_VERSION"                 -> binary dibuat untuk versi Node
 *    yang berbeda dengan yang dipakai menjalankan bot (ABI mismatch).
 *  - "invalid ELF header" / "wrong ELF"    -> binary dari OS/arsitektur lain,
 *    mis. node_modules ikut ter-upload dari Windows ke container Linux.
 */
function isNativeBindingError(error) {
  const pesan = String(error?.message ?? error);
  return (
    /could not locate the bindings file/i.test(pesan) ||
    /NODE_MODULE_VERSION/i.test(pesan) ||
    /invalid ELF header|wrong ELF class|not a valid Win32 application/i.test(pesan)
  );
}

/** Buang cache require agar binary hasil rebuild benar-benar dibaca ulang. */
function bersihkanCacheDriver() {
  for (const kunci of Object.keys(require.cache)) {
    if (kunci.includes('better-sqlite3') || kunci.includes(`${path.sep}bindings${path.sep}`)) {
      delete require.cache[kunci];
    }
  }
}

/**
 * Buka koneksi database, dan perbaiki sendiri kalau binary native-nya hilang
 * atau tidak cocok.
 *
 * PENTING: pada better-sqlite3 v12, `require()` SELALU berhasil — binary
 * native baru dimuat saat `new Database(...)` dipanggil. Jadi penjagaannya
 * harus membungkus pemanggilan konstruktor, bukan cuma require-nya. (Versi
 * lama melempar sejak require, dan itu tetap ikut tertangani di sini.)
 *
 * Driver dimuat lewat `createRequire`, bukan `import` statis di atas berkas,
 * supaya kegagalannya bisa DITANGKAP. Dengan import statis, prosesnya mati saat
 * modul dimuat — sebelum ada satu baris pun kode kita yang berjalan — sehingga
 * yang terlihat user cuma stack trace `bindings` yang membingungkan.
 *
 * `npm rebuild` menjalankan ulang script install milik better-sqlite3, yaitu
 * `prebuild-install || node-gyp rebuild`. Jalur pertama hanya MENGUNDUH binary
 * siap pakai yang cocok dengan versi Node saat ini — tidak butuh compiler — dan
 * itu sudah menyelesaikan sebagian besar kasus di panel.
 */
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

/**
 * Inisialisasi koneksi database dan buat schema
 */
function initDatabase() {
  if (db) return db;

  db = openSqlite(DB_PATH);

  // Optimasi performa SQLite
  db.pragma('journal_mode = WAL'); // Write-Ahead Logging untuk concurrent access
  db.pragma('synchronous = FULL'); // FULL untuk keamanan data saat crash/restart
  db.pragma('cache_size = -64000'); // 64MB cache
  db.pragma('foreign_keys = ON'); // Aktifkan foreign keys
  db.pragma('temp_store = MEMORY'); // Temp tables di memory
  db.pragma('wal_autocheckpoint = 100'); // Checkpoint setiap 100 pages untuk meminimalisir data loss

  // Dicek SEBELUM createTables(): tabel acc_groups yang baru pertama kali
  // dibuat berarti script baru saja di-update ke sistem .acc.
  const accGroupsBaru = !db
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'acc_groups'")
    .get();

  createTables();
  migrateSchema();

  // Sistem .acc membuat bot diam di semua grup yang belum diaktifkan owner.
  // Grup yang sudah punya sewa saat update diaktifkan otomatis SEKALI, supaya
  // pelanggan sewa lama tidak ikut mati.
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

/**
 * Migrasi schema: tambah kolom baru jika belum ada
 */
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

  // Kolom kedaluwarsa jadibot (.jadibot <nomor> <hari>). DB lama belum punya.
  const jadibotColumns = db
    .prepare('PRAGMA table_info(jadibot)')
    .all()
    .map((c) => c.name);
  if (!jadibotColumns.includes('expired_at')) {
    db.exec('ALTER TABLE jadibot ADD COLUMN expired_at INTEGER DEFAULT NULL');
  }

  // Hari aktif alarm (.addalarm ... | jumat). Kosong = setiap hari.
  const alarmColumns = db
    .prepare('PRAGMA table_info(alarms)')
    .all()
    .map((c) => c.name);
  if (!alarmColumns.includes('days')) {
    db.exec("ALTER TABLE alarms ADD COLUMN days TEXT DEFAULT ''");
  }
}

/**
 * Buat semua tabel yang dibutuhkan
 */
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

/**
 * Dapatkan instance database
 */
function getDb() {
  if (!db) {
    initDatabase();
  }
  return db;
}

/**
 * Tutup koneksi database dengan aman
 */
function closeDatabase() {
  if (db) {
    try {
      // Force WAL checkpoint sebelum close untuk memastikan semua data ter-flush ke disk
      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch (e) {
      // Ignore error jika checkpoint gagal (misalnya saat crash)
    }
    db.close();
    db = null;
    console.log('[✔] SQLite database closed (WAL checkpointed)');
  }
}

/**
 * Buat salinan database yang UTUH ke `destPath` selagi bot tetap berjalan.
 *
 * Dipakai fitur backup. Menyalin bot.db mentah-mentah saat bot hidup tidak
 * aman: di mode WAL data terbaru masih ada di bot.db-wal, dan checkpoint bisa
 * terjadi di tengah penyalinan, sehingga bot.db dan bot.db-wal di dalam zip
 * berasal dari detik yang berbeda — hasil restore bisa kehilangan data atau
 * "database disk image is malformed".
 *
 * `db.backup()` memakai Online Backup API milik SQLite: hasilnya satu titik
 * waktu yang konsisten, dan bot tetap bisa menulis selama proses berjalan.
 * Salinannya lalu dijadikan satu file mandiri (tanpa -wal/-shm) dan diperiksa
 * keutuhannya sebelum dipakai.
 *
 * @param {string} destPath lokasi file salinan
 * @returns {Promise<string>} destPath
 */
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

/**
 * Jalankan query dalam transaction untuk atomicity
 */
function runTransaction(fn) {
  const transaction = getDb().transaction(fn);
  return transaction();
}

/**
 * Helper: Parse JSON dengan fallback
 */
function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

/**
 * Helper: Stringify ke JSON
 */
function toJson(obj) {
  return JSON.stringify(obj);
}

// Tutup database saat process exit
process.on('exit', () => {
  closeDatabase();
});

process.on('SIGINT', () => {
  closeDatabase();
  process.exit(0);
});

// PENTING: Handle SIGTERM (dipakai oleh PM2, Docker, hosting panel saat restart)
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
