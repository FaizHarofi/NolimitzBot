import { getDb } from './database.js';
import { findUser, updateUser } from './users.js';

export const HOUSES = {
  gubuk: { name: 'Gubuk Kayu', price: 500, bonusHp: 20 },
  rumah: { name: 'Rumah Sederhana', price: 2000, bonusHp: 50 },
  vila: { name: 'Vila Mewah', price: 7500, bonusHp: 120 },
  istana: { name: 'Istana Kerajaan', price: 25000, bonusHp: 300 },
};

export function getRpgProfile(userId) {
  return getDb().prepare('SELECT * FROM rpg_profiles WHERE user_id = ?').get(userId) || null;
}

export function createRpgProfile(userId, name) {
  const cleanName = String(name || 'Petualang').trim().slice(0, 30) || 'Petualang';
  getDb()
    .prepare(
      `INSERT OR IGNORE INTO rpg_profiles (user_id, name) VALUES (?, ?)`
    )
    .run(userId, cleanName);
  return getRpgProfile(userId);
}

export function updateRpgProfile(userId, updates) {
  const keys = Object.keys(updates || {});
  if (!keys.length) return getRpgProfile(userId);
  const setSql = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => updates[k]);
  getDb()
    .prepare(`UPDATE rpg_profiles SET ${setSql} WHERE user_id = ?`)
    .run(...values, userId);
  return getRpgProfile(userId);
}

export function getRpgLeaderboard(limit = 10) {
  return getDb()
    .prepare('SELECT user_id, name, level, exp, crystal, diamond FROM rpg_profiles ORDER BY level DESC, exp DESC LIMIT ?')
    .all(limit);
}

export async function addUserMoney(senderLid, amount) {
  if (!amount) return 0;
  const user = await findUser(senderLid, 'rpg');
  if (!user) return 0;
  const [, userData] = user;
  const next = Math.max(0, (userData.money || 0) + amount);
  await updateUser(senderLid, { money: next });
  return next;
}

export function applyExpAndLevelUp(profile, gainedExp) {
  let exp = (profile.exp || 0) + gainedExp;
  let level = profile.level || 1;
  let maxHp = profile.max_hp || 100;
  let leveledUp = false;

  while (exp >= level * 100) {
    exp -= level * 100;
    level += 1;
    maxHp += 15;
    leveledUp = true;
  }

  return { exp, level, maxHp, leveledUp };
}

export function checkCooldown(lastTs, cooldownSec) {
  const now = Math.floor(Date.now() / 1000);
  const elapsed = now - (lastTs || 0);
  if (elapsed >= cooldownSec) return 0;
  return cooldownSec - elapsed;
}

export function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} menit ${s} detik` : `${s} detik`;
}
