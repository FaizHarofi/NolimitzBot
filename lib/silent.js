import { getDb, initDatabase } from './database.js';
import { nomorDari } from './cache.js';

initDatabase();

let stmtCache = {};

function getStmt(key, sql) {
  if (!stmtCache[key]) {
    stmtCache[key] = getDb().prepare(sql);
  }
  return stmtCache[key];
}

function setSilent(groupId, identitas, { sampai = 0, alasan = '', oleh = '' } = {}) {
  const nomor = nomorDari(identitas);
  if (!groupId || !nomor) return false;

  getStmt(
    'insertSilent',
    `INSERT INTO silent (group_id, user_id, until, reason, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(group_id, user_id) DO UPDATE SET
       until = excluded.until, reason = excluded.reason, created_by = excluded.created_by`,
  ).run(groupId, nomor, sampai, alasan, oleh);

  return true;
}

function removeSilent(groupId, ...identitas) {
  const nomor = identitas.map(nomorDari).filter(Boolean);
  if (!groupId || nomor.length === 0) return false;

  const tanda = nomor.map(() => '?').join(', ');
  const hasil = getDb()
    .prepare(`DELETE FROM silent WHERE group_id = ? AND user_id IN (${tanda})`)
    .run(groupId, ...nomor);

  return hasil.changes > 0;
}

function cekSilent(groupId, ...identitas) {
  const nomor = [...new Set(identitas.map(nomorDari).filter(Boolean))];
  if (!groupId || nomor.length === 0) return null;

  const tanda = nomor.map(() => '?').join(', ');
  const row = getDb()
    .prepare(`SELECT * FROM silent WHERE group_id = ? AND user_id IN (${tanda}) LIMIT 1`)
    .get(groupId, ...nomor);

  if (!row) return null;

  if (row.until && row.until <= Date.now()) {
    removeSilent(groupId, row.user_id);
    return null;
  }
  return row;
}

function listSilent(groupId) {
  const rows = getDb()
    .prepare('SELECT * FROM silent WHERE group_id = ? ORDER BY created_at')
    .all(groupId);

  const sekarang = Date.now();
  const aktif = [];

  for (const row of rows) {
    if (row.until && row.until <= sekarang) {
      removeSilent(groupId, row.user_id);
      continue;
    }
    aktif.push(row);
  }
  return aktif;
}

export { setSilent, removeSilent, cekSilent, listSilent };
