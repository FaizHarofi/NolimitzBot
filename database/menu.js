import fs from "fs/promises";
import path from "path";
import { pathToFileURL } from "url";
import { listCustomEndpoints } from "../lib/database.js";

const pluginsDir = path.join(process.cwd(), "plugins");

let cachedMenu = {};
let cachedBadges = {};
let lastUpdate = 0;
const CACHE_INTERVAL = 30 * 1000;

function resolveMenuCommands(pluginDefault, fileName = "") {
  const { Commands, MenuCommands } = pluginDefault ?? {};
  if (!Array.isArray(Commands)) return [];

  const bersih = (list) =>
    list.filter((cmd) => typeof cmd === "string" && cmd.trim()).map((cmd) => cmd.trim());

  const semua = bersih(Commands);
  if (semua.length === 0) return [];

  if (MenuCommands === "all" || MenuCommands === true) return semua;
  if (Array.isArray(MenuCommands)) {
    const dipilih = bersih(MenuCommands);
    if (dipilih.length > 0) return dipilih;
  }

  const dariNamaFile = normalisasi(fileName.replace(/\.js$/i, ""));
  const cocok = semua.find((cmd) => normalisasi(cmd) === dariNamaFile);

  return [cocok ?? semua[0]];
}

function normalisasi(teks) {
  return String(teks)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

async function loadMenu() {
  const menu = {};
  const badges = {};
  const dirents = await fs.readdir(pluginsDir, { withFileTypes: true });

  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue;

    const category = dirent.name.toLowerCase();
    const categoryPath = path.join(pluginsDir, dirent.name);
    const commands = [];

    const files = await fs.readdir(categoryPath);
    for (const file of files) {
      if (!file.endsWith(".js")) continue;

      const filePath = path.join(categoryPath, file);

      try {
        const moduleURL =
          pathToFileURL(filePath).href + "?cacheBust=" + Date.now();
        const plugin = await import(moduleURL);
        const pluginDefault = plugin.default || plugin;

        const resolved = resolveMenuCommands(pluginDefault, file);
        commands.push(...resolved);

        let badge = "";
        if (pluginDefault?.OnlyOwner) badge = " 🅞";
        else if (pluginDefault?.OnlyAdmin || category === "admin") badge = " 🅐";
        else if (pluginDefault?.OnlyPremium) badge = " 🅟";
        if (badge) {
          for (const c of resolved) {
            badges[c] = badge;
          }
        }
      } catch (err) {
        console.error(`❌ Gagal load file ${filePath}:`, err.message);
      }
    }

    if (commands.length > 0) {
      menu[category] = [...new Set(commands)].sort((a, b) => a.localeCompare(b));
    }
  }

  try {
    const customs = listCustomEndpoints();
    if (customs.length > 0) {
      menu.custom = customs.map((c) => c.command).sort((a, b) => a.localeCompare(b));
    }
  } catch {}

  const sortedMenu = {};
  for (const key of Object.keys(menu).sort((a, b) => a.localeCompare(b))) {
    sortedMenu[key] = menu[key];
  }

  cachedBadges = badges;
  return sortedMenu;
}

export function getMenuBadges() {
  return cachedBadges;
}

async function pluginsSignature() {
  const parts = [];
  const dirents = await fs.readdir(pluginsDir, { withFileTypes: true });
  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue;
    const categoryPath = path.join(pluginsDir, dirent.name);
    for (const file of await fs.readdir(categoryPath)) {
      if (!file.endsWith(".js")) continue;
      const stat = await fs.stat(path.join(categoryPath, file));
      parts.push(`${dirent.name}/${file}:${stat.mtimeMs}:${stat.size}`);
    }
  }
  return parts.sort().join("|");
}

let lastSignature = "";

export async function loadMenuOnce() {
  const now = Date.now();
  const empty = Object.keys(cachedMenu).length === 0;
  if (!empty && now - lastUpdate <= CACHE_INTERVAL) return cachedMenu;

  const signature = await pluginsSignature().catch(() => "");
  if (empty || !signature || signature !== lastSignature) {
    cachedMenu = await loadMenu();
    lastSignature = signature;
  }
  lastUpdate = now;
  return cachedMenu;
}

const menuProxy = new Proxy(
  {},
  {
    get(target, prop) {

      loadMenuOnce().catch(console.error);
      return cachedMenu[prop];
    },
    ownKeys() {
      loadMenuOnce().catch(console.error);
      return Reflect.ownKeys(cachedMenu);
    },
    getOwnPropertyDescriptor() {
      loadMenuOnce().catch(console.error);
      return { enumerable: true, configurable: true };
    },
  }
);

export default menuProxy;
