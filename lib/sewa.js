import { getDb, safeJsonParse, toJson, initDatabase } from './database.js';
import { accGroup, unaccGroup } from './accGroups.js';

initDatabase();

let stmtCache = {};

function getStmt(key, sql) {
  if (!stmtCache[key]) {
    stmtCache[key] = getDb().prepare(sql);
  }
  return stmtCache[key];
}

async function addSewa(id, userData) {
  try {
    const existing = getStmt('getById', 'SELECT id FROM sewa WHERE id = ?').get(id);

    if (existing) {

      const row = getStmt('getByIdFull', 'SELECT * FROM sewa WHERE id = ?').get(id);
      const currentData = safeJsonParse(row.data, {});
      const merged = {
        ...currentData,
        ...userData,
        updatedAt: new Date().toISOString(),
      };
      getStmt('updateSewa', 'UPDATE sewa SET data = ?, updated_at = ? WHERE id = ?')
        .run(toJson(merged), merged.updatedAt, id);
    } else {

      const newData = {
        ...userData,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      getStmt('insertSewa', `
        INSERT INTO sewa (id, data, created_at, updated_at) VALUES (?, ?, ?, ?)
      `).run(id, toJson(newData), newData.createdAt, newData.updatedAt);
    }

    accGroup(id, 'sewa');
    return true;
  } catch (error) {
    console.error('Error adding or updating group:', error);
    return false;
  }
}

async function updateSewa(id, updateData) {
  try {
    const row = getStmt('getByIdFull', 'SELECT * FROM sewa WHERE id = ?').get(id);
    if (!row) return false;

    const currentData = safeJsonParse(row.data, {});
    const merged = {
      ...currentData,
      ...updateData,
      updatedAt: new Date().toISOString(),
    };

    getStmt('updateSewa', 'UPDATE sewa SET data = ?, updated_at = ? WHERE id = ?')
      .run(toJson(merged), merged.updatedAt, id);

    return true;
  } catch (error) {
    console.error('Error updating group:', error);
    return false;
  }
}

async function deleteSewa(id) {
  try {
    const result = getStmt('deleteSewa', 'DELETE FROM sewa WHERE id = ?').run(id);

    if (result.changes > 0) unaccGroup(id);
    return result.changes > 0;
  } catch (error) {
    console.error('Error deleting group:', error);
    return false;
  }
}

async function findSewa(id) {
  try {
    const row = getStmt('getByIdFull', 'SELECT * FROM sewa WHERE id = ?').get(id);
    if (!row) return null;
    return safeJsonParse(row.data, null);
  } catch (error) {
    console.error('Error finding group:', error);
    return null;
  }
}

async function listSewa() {
  try {
    const rows = getStmt('readAll', 'SELECT * FROM sewa').all();
    const result = {};
    for (const row of rows) {
      result[row.id] = safeJsonParse(row.data, {});
    }
    return result;
  } catch (error) {
    console.error('Error finding group:', error);
    return null;
  }
}

async function saveSewa() {

}

export { saveSewa, addSewa, updateSewa, deleteSewa, findSewa, listSewa };
