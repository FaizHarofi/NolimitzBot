import { getDb, initDatabase } from './database.js';
import { nomorDari } from './cache.js';
import { getAllUsersWithBirthday } from './users.js';

initDatabase();

const stmtCache = {};
function getStmt(key, sql) {
  if (!stmtCache[key]) stmtCache[key] = getDb().prepare(sql);
  return stmtCache[key];
}

const keNomor = (ids) => [...new Set((ids || []).map(nomorDari).filter(Boolean))];

function nomorHp(ids) {
  const hp = (ids || []).find((id) => typeof id === 'string' && id.endsWith('@s.whatsapp.net'));
  return hp ? nomorDari(hp) : null;
}

function cariUltah(groupId, ids) {
  const nomor = keNomor(ids);
  if (!groupId || !nomor.length) return null;
  const tanda = nomor.map(() => '?').join(',');
  return (
    getDb()
      .prepare(
        `SELECT * FROM group_birthdays WHERE group_id = ? AND (user_num IN (${tanda}) OR phone_num IN (${tanda})) LIMIT 1`,
      )
      .get(groupId, ...nomor, ...nomor) || null
  );
}

function simpanUltah(groupId, ids, birthday, birthYear) {
  const lama = cariUltah(groupId, ids);
  const phone = nomorHp(ids);

  if (lama) {

    const lastWish = lama.birthday === birthday ? lama.last_wish : null;
    getStmt(
      'update',
      `UPDATE group_birthdays SET birthday = ?, birth_year = ?, last_wish = ?,
         phone_num = COALESCE(?, phone_num) WHERE group_id = ? AND user_num = ?`,
    ).run(birthday, birthYear ?? null, lastWish, phone, groupId, lama.user_num);
    return { diperbarui: true };
  }

  const kunci = keNomor(ids)[0];
  getStmt(
    'insert',
    `INSERT INTO group_birthdays (group_id, user_num, phone_num, birthday, birth_year)
       VALUES (?, ?, ?, ?, ?)`,
  ).run(groupId, kunci, phone, birthday, birthYear ?? null);
  return { diperbarui: false };
}

function daftarUltahGrup(groupId) {
  return getStmt('list', 'SELECT * FROM group_birthdays WHERE group_id = ?').all(groupId);
}

function hapusUltahGrup(groupId) {

  getStmt('markMigrated', 'INSERT OR IGNORE INTO group_birthdays_migrated (group_id) VALUES (?)').run(
    groupId,
  );
  return getStmt('deleteGroup', 'DELETE FROM group_birthdays WHERE group_id = ?').run(groupId).changes;
}

function hapusUltahSemua() {
  return getStmt('deleteAll', 'DELETE FROM group_birthdays').run().changes;
}

function tandaiUcapan(groupId, userNum, kunci) {
  getStmt('wish', 'UPDATE group_birthdays SET last_wish = ? WHERE group_id = ? AND user_num = ?').run(
    kunci,
    groupId,
    userNum,
  );
}

const sudahDipindah = new Set();

function pindahkanDataLama(groupId, participants) {
  if (!groupId || sudahDipindah.has(groupId)) return;
  if (!Array.isArray(participants) || !participants.length) return;

  const sudah = getStmt('isMigrated', 'SELECT 1 FROM group_birthdays_migrated WHERE group_id = ?').get(
    groupId,
  );
  if (sudah) {
    sudahDipindah.add(groupId);
    return;
  }

  const anggota = new Set(
    participants.flatMap((p) => [p.phoneNumber, p.id, p.jid, p.lid]).map(nomorDari).filter(Boolean),
  );

  const insert = getStmt(
    'insertLegacy',
    `INSERT OR IGNORE INTO group_birthdays (group_id, user_num, phone_num, birthday, birth_year, last_wish)
       VALUES (?, ?, ?, ?, ?, ?)`,
  );

  getDb().transaction(() => {
    for (const [id, user] of getAllUsersWithBirthday() || []) {
      if (!user?.birthday) continue;
      const ids = [id, ...(Array.isArray(user.aliases) ? user.aliases : [])];
      const nomor = keNomor(ids);
      if (!nomor.some((n) => anggota.has(n))) continue;
      if (cariUltah(groupId, ids)) continue;

      insert.run(
        groupId,
        nomor[0],
        nomorHp(ids),
        user.birthday,
        user.birthYear ?? null,
        user.lastBirthdayWish != null ? String(user.lastBirthdayWish) : null,
      );
    }
    getStmt('markMigrated', 'INSERT OR IGNORE INTO group_birthdays_migrated (group_id) VALUES (?)').run(
      groupId,
    );
  })();

  sudahDipindah.add(groupId);
}

export {
  cariUltah,
  simpanUltah,
  daftarUltahGrup,
  hapusUltahGrup,
  hapusUltahSemua,
  tandaiUcapan,
  pindahkanDataLama,
};
