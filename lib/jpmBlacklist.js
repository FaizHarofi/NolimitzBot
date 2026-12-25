import { getSetting, setSetting } from './database.js';

export function getJpmBlacklist() {
  try {
    const parsed = JSON.parse(getSetting('jpm_blacklist', '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function isJpmBlacklisted(jid) {
  return getJpmBlacklist().includes(jid);
}

export function addJpmBlacklist(jid) {
  const list = getJpmBlacklist();
  if (list.includes(jid)) return false;
  list.push(jid);
  setSetting('jpm_blacklist', JSON.stringify(list));
  return true;
}

export function removeJpmBlacklist(jid) {
  const list = getJpmBlacklist();
  const next = list.filter((x) => x !== jid);
  if (next.length === list.length) return false;
  setSetting('jpm_blacklist', JSON.stringify(next));
  return true;
}
