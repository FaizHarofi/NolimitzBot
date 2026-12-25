import { getSetting, setSetting } from './database.js';
import { loadMenuOnce } from '../database/menu.js';

const SETTING_KEY = 'disabled_menu';

function normalizeList(items) {
  if (!Array.isArray(items)) return [];
  const seen = new Set();
  for (const item of items) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean) seen.add(clean);
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

/**
 * Ambil daftar kategori dan command yang sedang dinonaktifkan secara global.
 */
function getDisabledMenu() {
  const raw = getSetting(SETTING_KEY, '');
  if (!raw) return { categories: [], commands: [] };

  try {
    const parsed = JSON.parse(raw);
    return {
      categories: normalizeList(parsed?.categories),
      commands: normalizeList(parsed?.commands),
    };
  } catch {
    return { categories: [], commands: [] };
  }
}

function saveDisabledMenu(data) {
  const normalized = {
    categories: normalizeList(data?.categories),
    commands: normalizeList(data?.commands),
  };
  setSetting(SETTING_KEY, JSON.stringify(normalized));
  return normalized;
}

/**
 * Cek apakah command atau kategorinya sedang dinonaktifkan secara global.
 */
function isGlobalDisabled(command, category = '') {
  const cmd = String(command || '').trim().toLowerCase();
  const cat = String(category || '').trim().toLowerCase();
  if (!cmd && !cat) return false;

  const { categories, commands } = getDisabledMenu();
  if (cat && categories.includes(cat)) return true;
  if (cmd && commands.includes(cmd)) return true;
  return false;
}

/**
 * Nonaktifkan kategori menu atau command secara global.
 */
async function disableGlobalTarget(rawTarget) {
  const target = String(rawTarget || '').trim().toLowerCase();
  if (!target) return { ok: false, reason: 'empty' };

  const menuData = await loadMenuOnce();
  const isCategory = Object.prototype.hasOwnProperty.call(menuData, target);
  const current = getDisabledMenu();

  if (isCategory) {
    const already = current.categories.includes(target);
    if (!already) {
      current.categories.push(target);
      saveDisabledMenu(current);
    }
    return { ok: true, kind: 'category', target, already };
  }

  const already = current.commands.includes(target);
  if (!already) {
    current.commands.push(target);
    saveDisabledMenu(current);
  }
  return { ok: true, kind: 'command', target, already };
}

/**
 * Aktifkan kembali kategori menu atau command secara global.
 */
function enableGlobalTarget(rawTarget) {
  const target = String(rawTarget || '').trim().toLowerCase();
  if (!target) return { ok: false, reason: 'empty' };

  const current = getDisabledMenu();
  const catIdx = current.categories.indexOf(target);
  const cmdIdx = current.commands.indexOf(target);

  if (catIdx === -1 && cmdIdx === -1) {
    return { ok: false, reason: 'not_found', target };
  }

  const kind = catIdx !== -1 ? 'category' : 'command';
  if (catIdx !== -1) current.categories.splice(catIdx, 1);
  if (cmdIdx !== -1) current.commands.splice(cmdIdx, 1);
  saveDisabledMenu(current);

  return { ok: true, kind, target };
}

/**
 * Saring objek menu agar kategori dan command yang dinonaktifkan global disembunyikan.
 */
function filterMenuData(menuData) {
  const { categories, commands } = getDisabledMenu();
  if (categories.length === 0 && commands.length === 0) return menuData;

  const disabledCats = new Set(categories);
  const disabledCmds = new Set(commands);
  const filtered = {};

  for (const [category, items] of Object.entries(menuData || {})) {
    if (disabledCats.has(category.toLowerCase())) continue;
    const kept = (Array.isArray(items) ? items : []).filter((item) => {
      const cmdName = typeof item === 'string' ? item : item?.command;
      return cmdName && !disabledCmds.has(String(cmdName).toLowerCase());
    });
    if (kept.length > 0) {
      filtered[category] = kept;
    }
  }

  return filtered;
}

export {
  getDisabledMenu,
  isGlobalDisabled,
  disableGlobalTarget,
  enableGlobalTarget,
  filterMenuData,
};
