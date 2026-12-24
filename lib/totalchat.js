import { getDb, initDatabase } from './database.js';

initDatabase();

function bareNumber(nilai) {
  if (typeof nilai !== 'string' || !nilai) return null;
  const depan = nilai.split('@')[0].split(':')[0];
  return depan || null;
}

function getToday() {
  return new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

let stmtCache = {};

function getStmt(key, sql) {
  if (!stmtCache[key]) {
    stmtCache[key] = getDb().prepare(sql);
  }
  return stmtCache[key];
}

function incrementUserChatCount(groupId, userId) {

  const key = bareNumber(userId) || userId;

  const existing = getStmt('getChat', 'SELECT * FROM totalchat WHERE group_id = ? AND user_id = ?')
    .get(groupId, key);

  if (existing) {
    getStmt('incrementChat', 'UPDATE totalchat SET count = count + 1 WHERE group_id = ? AND user_id = ?')
      .run(groupId, key);
  } else {
    getStmt('insertChat', 'INSERT INTO totalchat (group_id, user_id, count, created_at) VALUES (?, ?, 1, ?)')
      .run(groupId, key, getToday());
  }
}

function getUserChatCount(groupId, userId) {
  const key = bareNumber(userId) || userId;
  const row = getStmt('getChat', 'SELECT * FROM totalchat WHERE group_id = ? AND user_id = ?')
    .get(groupId, key);
  return row ? row.count : 0;
}

function getTotalChatPerGroup(groupId) {
  const rows = getStmt('getChatByGroup', 'SELECT * FROM totalchat WHERE group_id = ?').all(groupId);
  const result = {};
  for (const row of rows) {

    const key = bareNumber(row.user_id) || row.user_id;
    result[key] = (result[key] || 0) + row.count;
  }
  return result;
}

async function resetTotalChatPerGroup(groupId) {
  const result = getStmt('deleteChatByGroup', 'DELETE FROM totalchat WHERE group_id = ?').run(groupId);
  return result.changes > 0;
}

async function resetAllTotalChat() {
  getStmt('deleteAllChat', 'DELETE FROM totalchat').run();
}

export {
  incrementUserChatCount,
  getUserChatCount,
  getTotalChatPerGroup,
  resetTotalChatPerGroup,
  resetAllTotalChat,
};
