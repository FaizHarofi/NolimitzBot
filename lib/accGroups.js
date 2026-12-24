import { getDb, initDatabase } from './database.js';

initDatabase();

const MUAT_ULANG_MS = 60 * 1000;

let accSet = null;
let dimuatPada = 0;

function muatAccSet() {
  const rows = getDb().prepare('SELECT id FROM acc_groups').all();
  accSet = new Set(rows.map((row) => row.id));
  dimuatPada = Date.now();
}

function isAccGroup(groupId) {
  if (!groupId) return false;
  if (!accSet || Date.now() - dimuatPada > MUAT_ULANG_MS) muatAccSet();
  return accSet.has(groupId);
}

function accGroup(groupId, addedBy = 'owner') {
  if (!groupId?.endsWith('@g.us')) return false;
  const hasil = getDb()
    .prepare(
      "INSERT OR IGNORE INTO acc_groups (id, added_by, created_at) VALUES (?, ?, datetime('now'))",
    )
    .run(groupId, addedBy);
  if (accSet) accSet.add(groupId);
  return hasil.changes > 0;
}

function unaccGroup(groupId) {
  if (!groupId) return false;
  const hasil = getDb().prepare('DELETE FROM acc_groups WHERE id = ?').run(groupId);
  if (accSet) accSet.delete(groupId);
  return hasil.changes > 0;
}

function accGroups(groupIds = [], addedBy = 'owner') {
  const db = getDb();
  let baru = 0;
  const insert = db.prepare(
    "INSERT OR IGNORE INTO acc_groups (id, added_by, created_at) VALUES (?, ?, datetime('now'))",
  );

  db.transaction(() => {
    for (const id of groupIds) {
      if (!id?.endsWith('@g.us')) continue;
      if (insert.run(id, addedBy).changes > 0) baru++;
      if (accSet) accSet.add(id);
    }
  })();

  return baru;
}

function unaccAll({ ikutSewa = false } = {}) {
  const db = getDb();
  const sewaDilewati = ikutSewa
    ? 0
    : db.prepare("SELECT COUNT(*) AS c FROM acc_groups WHERE added_by = 'sewa'").get().c;

  const hasil = ikutSewa
    ? db.prepare('DELETE FROM acc_groups').run()
    : db.prepare("DELETE FROM acc_groups WHERE added_by != 'sewa'").run();

  accSet = null;
  return { dimatikan: hasil.changes, sewaDilewati };
}

function listAccGroups() {
  return getDb().prepare('SELECT * FROM acc_groups ORDER BY created_at').all();
}

export { isAccGroup, accGroup, accGroups, unaccGroup, unaccAll, listAccGroups };
