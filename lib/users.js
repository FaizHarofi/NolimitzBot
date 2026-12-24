import config from '../config.js';
import { getDb, getSetting, safeJsonParse, toJson, initDatabase } from './database.js';

initDatabase();

const MS_IN_A_DAY = 24 * 60 * 60 * 1000;

let stmtCache = {};

function getStmt(key, sql) {
  if (!stmtCache[key]) {
    stmtCache[key] = getDb().prepare(sql);
  }
  return stmtCache[key];
}

function rowToUser(row) {
  if (!row) return null;
  return {
    username: row.username,
    aliases: safeJsonParse(row.aliases, []),
    money: row.money,
    limit: row.limit_count,
    level_cache: row.level_cache,
    level: row.level,
    role: row.role,
    achievement: row.achievement,
    status: row.status,
    premium: row.premium || undefined,
    afk: safeJsonParse(row.afk, { lastchat: 0, alasan: null }),
    birthday: row.birthday || undefined,
    birthYear: row.birth_year || undefined,
    lastBirthdayWish: row.last_birthday_wish || undefined,
    lastClaim: row.last_claim || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generateUUID() {
  return (
    'xxxxxxxxyxxxxyxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    }) + Date.now().toString(16)
  );
}

async function readUsers() {
  const rows = getStmt('readAll', 'SELECT * FROM users').all();
  const result = {};
  for (const row of rows) {
    result[row.id] = rowToUser(row);
  }
  return result;
}

function addUser(id, userData) {
  try {
    const existing = getStmt('getById', 'SELECT id FROM users WHERE id = ?').get(id);
    if (existing) return false;

    getStmt(
      'insertUser',
      `
      INSERT INTO users (id, username, aliases, money, limit_count, level_cache, level, role, achievement, status, premium, afk, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      id,
      userData.username || `user_${id}`,
      toJson(userData.aliases || [id]),
      userData.money || 0,
      userData.limit || 0,
      userData.level_cache || 0,
      userData.level || 1,
      userData.role || 'user',
      userData.achievement || 'gamers',
      userData.status || 'active',
      userData.premium || null,
      toJson(userData.afk || { lastchat: 0, alasan: null }),
      new Date().toISOString(),
      new Date().toISOString(),
    );
    return true;
  } catch (error) {
    console.error('❌ Error addUser:', error.message);
    return false;
  }
}

const numberIndex = new Map();

const digitsOf = (value) => String(value ?? '').replace(/\D/g, '');

function parseAliases(row) {
  const aliases = safeJsonParse(row?.aliases, []);
  return Array.isArray(aliases) ? aliases : [];
}

function rowHasNumber(row, number) {
  return parseAliases(row).some((alias) => digitsOf(alias) === number);
}

function indexRow(row) {
  for (const alias of parseAliases(row)) {
    const number = digitsOf(alias);

    if (number && !numberIndex.has(number)) numberIndex.set(number, row.id);
  }
}

function findRowByNumber(number) {
  if (!number) return undefined;

  const cachedId = numberIndex.get(number);
  if (cachedId) {
    const row = getStmt('rowById', 'SELECT * FROM users WHERE id = ?').get(cachedId);
    if (row && rowHasNumber(row, number)) return row;
    numberIndex.delete(number);
  }

  const candidates = getStmt(
    'rowsByAliasLike',
    'SELECT * FROM users WHERE aliases LIKE ? ORDER BY rowid',
  ).all(`%${number}%`);

  for (const row of candidates) {
    if (rowHasNumber(row, number)) {
      indexRow(row);
      return row;
    }
  }
  return undefined;
}

function findRowByExactAlias(jid) {
  if (!jid) return undefined;
  const byNumber = findRowByNumber(digitsOf(jid));
  if (byNumber && parseAliases(byNumber).includes(jid)) return byNumber;

  const candidates = getStmt(
    'rowsByAliasLike',
    'SELECT * FROM users WHERE aliases LIKE ? ORDER BY rowid',
  ).all(`%${jid}%`);
  return candidates.find((row) => parseAliases(row).includes(jid));
}

function isUserRegistered(jid) {
  return Boolean(findRowByExactAlias(jid));
}

function findUserByAnyId(jid) {
  const row = findRowByExactAlias(jid);
  return row ? [row.id, rowToUser(row)] : undefined;
}

function findUserByDocId(docId) {
  if (!docId) return undefined;
  const row = getStmt('byDocId', 'SELECT * FROM users WHERE id = ?').get(docId);
  if (!row) return undefined;
  return [row.id, rowToUser(row)];
}

function findUserByUsername(username) {
  const uname = username.toLowerCase();
  const row = getStmt('byUsername', 'SELECT * FROM users WHERE username = ?').get(uname);
  if (!row) return undefined;
  return [row.id, rowToUser(row)];
}

function registerUser(jid, username) {
  const uname = username.toLowerCase();

  const userByUsername = findUserByUsername(uname);
  const userByJid = findUserByAnyId(jid);

  if (!userByUsername) {
    if (!userByJid) {

      const userId = generateUUID();
      getStmt(
        'insertUser',
        `
        INSERT INTO users (id, username, aliases, money, limit_count, level_cache, level, role, achievement, status, premium, afk, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(
        userId,
        uname,
        toJson([jid]),
        0,
        0,
        0,
        1,
        'user',
        'gamers',
        'active',
        null,
        toJson({ lastchat: 0, alasan: null }),
        new Date().toISOString(),
        new Date().toISOString(),
      );
      return userId;
    } else {
      return 'registered';
    }
  }

  const [usernameUserId, usernameUser] = userByUsername;

  if (userByJid) {
    const [jidUserId] = userByJid;
    if (jidUserId === usernameUserId) {
      return 'registered';
    } else {
      return 'taken';
    }
  } else {
    const isLid = jid.endsWith('@lid');
    const isWa = jid.endsWith('@s.whatsapp.net');

    const hasSameType = usernameUser.aliases.some(
      (existing) =>
        (isLid && existing.endsWith('@lid')) || (isWa && existing.endsWith('@s.whatsapp.net')),
    );

    if (!hasSameType) {

      const newAliases = [...usernameUser.aliases, jid];
      getStmt('updateAliases', 'UPDATE users SET aliases = ?, updated_at = ? WHERE id = ?').run(
        toJson(newAliases),
        new Date().toISOString(),
        usernameUserId,
      );
      return 'registered';
    } else {
      return 'taken';
    }
  }
}

function updateUser(id, updateData) {
  const cariData = findUser(id, 'Debug 2');
  if (!cariData) return false;

  const [docId, oldData] = cariData;

  if (updateData.money !== undefined) {
    updateData.money = Math.max(0, updateData.money);
  }
  if (updateData.limit !== undefined) {
    updateData.limit = Math.max(0, updateData.limit);
  }

  const merged = { ...oldData, ...updateData };

  getStmt(
    'updateUser',
    `
    UPDATE users SET
      username = ?, aliases = ?, money = ?, limit_count = ?,
      level_cache = ?, level = ?, role = ?, achievement = ?,
      status = ?, premium = ?, afk = ?,
      birthday = ?, birth_year = ?, last_birthday_wish = ?,
      last_claim = ?, updated_at = ?
    WHERE id = ?
  `,
  ).run(
    merged.username,
    toJson(merged.aliases ?? []),
    merged.money ?? 0,
    merged.limit ?? 0,
    merged.level_cache ?? 0,
    merged.level ?? 1,
    merged.role ?? 'user',
    merged.achievement ?? 'gamers',
    merged.status ?? 'active',
    merged.premium ?? null,
    toJson(merged.afk ?? { lastchat: 0, alasan: null }),
    merged.birthday ?? null,
    merged.birthYear ?? null,
    merged.lastBirthdayWish ?? null,
    merged.lastClaim ?? null,
    new Date().toISOString(),
    docId,
  );

  return true;
}

function deleteUser(id) {
  const result = getStmt('deleteUser', 'DELETE FROM users WHERE id = ?').run(id);
  return result.changes > 0;
}

function linkUserLid(pnJid, lidJid) {
  if (!pnJid?.endsWith('@s.whatsapp.net') || !lidJid?.endsWith('@lid')) return 'none';

  const pnUser = findUserByAnyId(pnJid);
  const lidUser = findUserByAnyId(lidJid);
  if (!pnUser && !lidUser) return 'none';

  const addAlias = ([docId, data], jid) => {
    if (data.aliases.includes(jid)) return;
    getStmt('updateAliases', 'UPDATE users SET aliases = ?, updated_at = ? WHERE id = ?').run(
      toJson([...data.aliases, jid]),
      new Date().toISOString(),
      docId,
    );
  };

  if (!lidUser) {
    addAlias(pnUser, lidJid);
    return 'linked';
  }
  if (!pnUser) {
    addAlias(lidUser, pnJid);
    return 'linked';
  }

  const [pnId, pn] = pnUser;
  const [lidId, lid] = lidUser;
  if (pnId === lidId) return 'none';

  const later = (a, b) => (!a ? b : !b ? a : new Date(a) > new Date(b) ? a : b);
  const isAutoName = (name) => !name || name.startsWith('user_');
  const higher = (pn.level || 0) > (lid.level || 0) ? pn : lid;

  const merged = {

    username: isAutoName(lid.username) && !isAutoName(pn.username) ? pn.username : lid.username,
    aliases: [...new Set([...lid.aliases, ...pn.aliases])],
    money: (lid.money || 0) + (pn.money || 0),
    limit: (lid.limit || 0) + (pn.limit || 0),
    level: higher.level || 1,
    level_cache: higher.level_cache || 0,
    role: lid.role !== 'user' ? lid.role : pn.role,
    premium: later(lid.premium, pn.premium) ?? null,
    birthday: lid.birthday ?? pn.birthday ?? null,
    birthYear: lid.birthYear ?? pn.birthYear ?? null,
    lastBirthdayWish: later(lid.lastBirthdayWish, pn.lastBirthdayWish) ?? null,
    lastClaim: later(lid.lastClaim, pn.lastClaim) ?? null,
    createdAt: pn.createdAt < lid.createdAt ? pn.createdAt : lid.createdAt,
  };

  getDb().transaction(() => {

    deleteUser(pnId);
    getStmt(
      'mergeUser',
      `
      UPDATE users SET
        username = ?, aliases = ?, money = ?, limit_count = ?,
        level_cache = ?, level = ?, role = ?, premium = ?,
        birthday = ?, birth_year = ?, last_birthday_wish = ?,
        last_claim = ?, created_at = ?, updated_at = ?
      WHERE id = ?
    `,
    ).run(
      merged.username,
      toJson(merged.aliases),
      merged.money,
      merged.limit,
      merged.level_cache,
      merged.level,
      merged.role,
      merged.premium,
      merged.birthday,
      merged.birthYear,
      merged.lastBirthdayWish,
      merged.lastClaim,
      merged.createdAt,
      new Date().toISOString(),
      lidId,
    );
  })();

  return 'merged';
}

function findUser(id, options = 'any') {

  if (!id) return null;

  let user = findUserByUsername(id);
  if (user) return user;

  const row = findRowByNumber(digitsOf(id));
  if (row) return [row.id, rowToUser(row)];

  try {
    const username = `user_${id.toLowerCase()}`;

    const registerResult = registerUser(id, username);

    if (registerResult && registerResult !== 'registered' && registerResult !== 'taken') {
      user = findUserByDocId(registerResult);
      if (user) return user;
    }

    user = resolveUser(id);
    if (user) return user;
  } catch (error) {
    console.log('GAGAL REGISTER OTOMATIS:', error);
  }

  return null;
}

function resolveUser(id) {
  if (!id) return null;

  const byUsername = findUserByUsername(id);
  if (byUsername) return byUsername;

  const row = findRowByNumber(digitsOf(id));
  if (row) return [row.id, rowToUser(row)];

  return null;
}

function resolveUserAny(identifiers) {
  const list = Array.isArray(identifiers) ? identifiers : [identifiers];
  for (const identifier of list) {
    if (!identifier) continue;
    const found = resolveUser(identifier);
    if (found) return found;
  }
  return null;
}

function transferBalance(fromIdentifier, toIdentifier, amount, field = 'money') {
  const column = field === 'limit' ? 'limit_count' : 'money';

  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
    return { ok: false, reason: 'amount' };
  }

  const from = resolveUserAny(fromIdentifier);
  if (!from) return { ok: false, reason: 'sender_not_found' };
  const to = resolveUserAny(toIdentifier);
  if (!to) return { ok: false, reason: 'recipient_not_found' };

  const fromDocId = from[0];
  const toDocId = to[0];

  if (fromDocId === toDocId) return { ok: false, reason: 'self' };

  try {
    const db = getDb();
    const run = db.transaction(() => {
      const fromRow = db.prepare(`SELECT ${column} AS val FROM users WHERE id = ?`).get(fromDocId);
      const toRow = db.prepare(`SELECT ${column} AS val FROM users WHERE id = ?`).get(toDocId);
      if (!fromRow) throw new Error('sender_not_found');
      if (!toRow) throw new Error('recipient_not_found');

      const fromBefore = Number(fromRow.val) || 0;
      const toBefore = Number(toRow.val) || 0;

      if (fromBefore < amount) throw new Error('insufficient');

      const fromAfter = fromBefore - amount;
      const toAfter = toBefore + amount;
      const now = new Date().toISOString();

      db.prepare(`UPDATE users SET ${column} = ?, updated_at = ? WHERE id = ?`).run(
        fromAfter,
        now,
        fromDocId,
      );
      db.prepare(`UPDATE users SET ${column} = ?, updated_at = ? WHERE id = ?`).run(
        toAfter,
        now,
        toDocId,
      );

      const vFrom = Number(
        db.prepare(`SELECT ${column} AS val FROM users WHERE id = ?`).get(fromDocId).val,
      );
      const vTo = Number(
        db.prepare(`SELECT ${column} AS val FROM users WHERE id = ?`).get(toDocId).val,
      );
      if (vFrom !== fromAfter || vTo !== toAfter) throw new Error('verification_failed');

      return { fromBefore, fromAfter, toBefore, toAfter };
    });

    const result = run();
    return { ok: true, fromDocId, toDocId, ...result };
  } catch (err) {

    const known = ['insufficient', 'verification_failed', 'sender_not_found', 'recipient_not_found'];
    return {
      ok: false,
      reason: known.includes(err.message) ? err.message : 'error',
      detail: err.message,
    };
  }
}

function isPremiumUser(remoteJid) {
  const dataUsers = findUser(remoteJid, 'debug isPremiumUser');
  if (!dataUsers) return false;

  const [docId, userData] = dataUsers;
  const premiumDate = new Date(userData.premium);
  return !isNaN(premiumDate) && premiumDate > new Date();
}

async function resetMoney() {
  getStmt('resetMoney', 'UPDATE users SET money = 0, updated_at = ?').run(new Date().toISOString());
}

function resetMemberOld() {
  const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
  const cutoff = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();
  const result = getStmt('deleteMemberOld', 'DELETE FROM users WHERE updated_at < ?').run(cutoff);
  return result.changes;
}

async function resetLimit() {
  getStmt('resetLimit', 'UPDATE users SET limit_count = 0, updated_at = ?').run(
    new Date().toISOString(),
  );
}

async function resetLevel() {
  getStmt('resetLevel', 'UPDATE users SET level = 0, updated_at = ?').run(new Date().toISOString());
}

async function resetUsers() {
  getStmt('deleteAllUsers', 'DELETE FROM users').run();
}

async function resetOwners() {
  getStmt('deleteAllOwners', 'DELETE FROM owners').run();
}

function getInactiveUsers() {
  const sevenDaysAgo = new Date(Date.now() - 7 * MS_IN_A_DAY).toISOString();
  const rows = getStmt(
    'inactiveUsers',
    'SELECT id, updated_at FROM users WHERE updated_at < ?',
  ).all(sevenDaysAgo);
  return rows.map((row) => ({ id: row.id, updatedAt: row.updated_at }));
}

function getActiveUsers(TOTAL_HARI_SIDER) {
  const cutoff = new Date(Date.now() - TOTAL_HARI_SIDER * MS_IN_A_DAY).toISOString();
  const rows = getStmt('activeUsers', 'SELECT id, updated_at FROM users WHERE updated_at >= ?').all(
    cutoff,
  );
  return rows.map((row) => ({ id: row.id, updatedAt: row.updated_at }));
}

function markUserActive(jid) {
  if (!jid) return false;
  try {

    const result = findUser(jid, 'markUserActive');
    if (!result) return false;

    const docId = Array.isArray(result) ? result[0] : result;
    if (!docId) return false;

    getStmt('touchUpdatedAt', 'UPDATE users SET updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      docId,
    );
    return true;
  } catch (error) {
    console.error('❌ Error markUserActive:', error.message);
    return false;
  }
}

function getActiveUserIdentifiers(days) {
  const cutoff = new Date(Date.now() - days * MS_IN_A_DAY).toISOString();
  const rows = getStmt(
    'activeUserAliases',
    'SELECT aliases FROM users WHERE updated_at >= ?',
  ).all(cutoff);

  const identifiers = new Set();
  for (const row of rows) {
    const aliases = safeJsonParse(row.aliases, []);
    if (!Array.isArray(aliases)) continue;
    for (const alias of aliases) {
      if (!alias) continue;
      identifiers.add(alias);
      const number = alias.replace(/\D/g, '');
      if (number) identifiers.add(number);
    }
  }
  return identifiers;
}

function filterSiderParticipants(participants, days) {
  const activeIds = getActiveUserIdentifiers(days);

  return (participants || []).filter((p) => {
    for (const ident of [p.phoneNumber, p.id]) {
      if (!ident) continue;
      if (activeIds.has(ident)) return false;
      const number = ident.replace(/\D/g, '');
      if (number && activeIds.has(number)) return false;
    }
    return true;
  });
}

let dbOwner = [];

function loadOwners() {
  const rows = getStmt('allOwners', 'SELECT number FROM owners').all();
  dbOwner = rows.map((r) => r.number);
}

loadOwners();

function parseOwnerEntry(raw) {
  if (typeof raw !== 'string') return { id: '', name: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { id: '', name: '' };
  const sepIdx = trimmed.search(/[,|]/);
  if (sepIdx === -1) return { id: trimmed, name: '' };
  return {
    id: trimmed.slice(0, sepIdx).trim(),
    name: trimmed.slice(sepIdx + 1).trim(),
  };
}

function generateAllOwnerIds() {
  try {
    const ownerNumbers = Array.isArray(config?.owner_number) ? config.owner_number : [];
    const dbOwnerNumbers = Array.isArray(dbOwner) ? dbOwner : [];
    let sudoNumbers = [];
    try {
      const parsed = JSON.parse(getSetting('sudo_list', '[]'));
      if (Array.isArray(parsed)) sudoNumbers = parsed;
    } catch {}
    const rawIds = [...ownerNumbers, ...dbOwnerNumbers, ...sudoNumbers];
    const allIds = new Set();

    for (const raw of rawIds) {
      let { id: base } = parseOwnerEntry(raw);
      if (!base) continue;

      if (base.includes('@')) {
        const parts = base.split('@');
        if (parts[0]) {
          allIds.add(base);
          base = parts[0];
        } else {
          continue;
        }
      }

      allIds.add(`${base}@s.whatsapp.net`);
      allIds.add(`${base}@lid`);
    }

    return Array.from(allIds);
  } catch (error) {
    console.error('Error in generateAllOwnerIds:', error);
    return [];
  }
}

function isOwner(remoteJid) {
  const ownerIds = generateAllOwnerIds();
  return ownerIds.includes(remoteJid);
}

function claimAfkReturn(id) {
  const user = resolveUser(id);
  if (!user) return null;

  const [docId, userData] = user;
  if (userData.status !== 'afk' || !userData.afk) return null;

  const hasil = getStmt(
    'clearAfk',
    "UPDATE users SET status = 'aktif', afk = ?, updated_at = ? WHERE id = ? AND status = 'afk'",
  ).run(toJson({ lastchat: 0, alasan: null }), new Date().toISOString(), docId);

  return hasil.changes > 0 ? userData.afk : null;
}

function hasOwner() {
  return generateAllOwnerIds().length > 0;
}

function formatJid(number) {
  if (!number.includes('@')) {
    return `${number}@s.whatsapp.net`;
  }
  return number;
}

function listOwner() {
  const ownerJids = (Array.isArray(config.owner_number) ? config.owner_number : [])
    .map((entry) => parseOwnerEntry(entry).id)
    .filter(Boolean)
    .map(formatJid);
  const dbJids = dbOwner.map(formatJid);

  return [...ownerJids, ...dbJids];
}
function addOwner(number) {
  if (dbOwner.includes(number)) return false;
  try {
    getStmt('insertOwner', 'INSERT OR IGNORE INTO owners (number) VALUES (?)').run(number);
    dbOwner.push(number);
    return true;
  } catch {
    return false;
  }
}

function delOwner(number) {
  const index = dbOwner.indexOf(number);
  if (index === -1) return false;
  getStmt('deleteOwner', 'DELETE FROM owners WHERE number = ?').run(number);
  dbOwner.splice(index, 1);
  return true;
}

async function saveUsers() {

}
async function saveOwners() {

}

const db = new Proxy(
  {},
  {
    get(target, prop) {

      const rows = getStmt('allUsersFull', 'SELECT * FROM users').all();
      const result = {};
      for (const row of rows) {
        result[row.id] = rowToUser(row);
      }
      return result[prop];
    },
    set(target, prop, value) {

      if (value && typeof value === 'object') {
        const existing = getStmt('getById', 'SELECT id FROM users WHERE id = ?').get(prop);
        if (existing) {
          updateUser(prop, value);
        } else {
          addUser(prop, value);
        }
      }
      return true;
    },
    has(target, prop) {
      const row = getStmt('getById', 'SELECT id FROM users WHERE id = ?').get(prop);
      return !!row;
    },
    ownKeys() {
      const rows = getStmt('allIds', 'SELECT id FROM users').all();
      return rows.map((r) => r.id);
    },
    getOwnPropertyDescriptor(target, prop) {
      const row = getStmt('getById', 'SELECT id FROM users WHERE id = ?').get(prop);
      if (row) {
        return { configurable: true, enumerable: true, value: rowToUser(row) };
      }
      return undefined;
    },
  },
);

function getAllUsersWithBirthday() {
  const rows = getStmt('usersWithBirthday', 'SELECT * FROM users WHERE birthday IS NOT NULL').all();
  return rows.map((row) => [row.id, rowToUser(row)]);
}

export {
  readUsers,
  addUser,
  updateUser,
  deleteUser,
  findUser,
  resolveUser,
  resolveUserAny,
  transferBalance,
  getInactiveUsers,
  getActiveUsers,
  markUserActive,
  getActiveUserIdentifiers,
  filterSiderParticipants,
  isPremiumUser,
  isOwner,
  hasOwner,
  claimAfkReturn,
  linkUserLid,
  listOwner,
  parseOwnerEntry,
  addOwner,
  delOwner,
  saveUsers,
  saveOwners,
  resetUsers,
  resetOwners,
  resetMoney,
  resetLimit,
  resetLevel,
  resetMemberOld,
  registerUser,
  isUserRegistered,
  getAllUsersWithBirthday,
  db,
  dbOwner,
};
