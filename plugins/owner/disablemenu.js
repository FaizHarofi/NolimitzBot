import { loadMenuOnce } from "../../database/menu.js";
import {
  getDisabledMenu,
  disableGlobalTarget,
  enableGlobalTarget,
} from "../../lib/disableMenu.js";

function formatDisabledSummary(prefix) {
  const { categories, commands } = getDisabledMenu();
  const catText =
    categories.length > 0 ? categories.map((c) => `• ${c}`).join("\n") : "_Tidak ada_";
  const cmdText =
    commands.length > 0 ? commands.map((c) => `• ${c}`).join("\n") : "_Tidak ada_";

  return (
    `🔒 *DAFTAR MENU / FITUR NONAKTIF (GLOBAL)*\n\n` +
    `*Kategori:*\n${catText}\n\n` +
    `*Command:*\n${cmdText}\n\n` +
    `_Cara pakai:_\n` +
    `• \`${prefix}disablemenu <kategori|command>\`\n` +
    `• \`${prefix}enablemenu <kategori|command>\``
  );
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const target = String(content || "").trim().toLowerCase();

  if (!target) {
    return await sock.sendMessage(
      remoteJid,
      { text: formatDisabledSummary(prefix) },
      { quoted: message }
    );
  }

  if (command === "enablemenu") {
    const res = enableGlobalTarget(target);
    if (!res.ok) {
      return await sock.sendMessage(
        remoteJid,
        {
          text: `⚠️ *${target}* tidak ditemukan di daftar nonaktif global.\n\nKetik \`${prefix}disablemenu\` untuk melihat daftarnya.`,
        },
        { quoted: message }
      );
    }

    const label = res.kind === "category" ? "Kategori menu" : "Command";
    return await sock.sendMessage(
      remoteJid,
      { text: `✅ *${label}* \`${res.target}\` berhasil diaktifkan kembali secara global.` },
      { quoted: message }
    );
  }

  if (["disablemenu", "enablemenu"].includes(target)) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Command \`${target}\` tidak bisa dinonaktifkan.` },
      { quoted: message }
    );
  }

  const menuData = await loadMenuOnce();
  const isCategory = Object.prototype.hasOwnProperty.call(menuData, target);
  const res = await disableGlobalTarget(target);
  const label = isCategory ? "Kategori menu" : "Command";

  if (res.already) {
    return await sock.sendMessage(
      remoteJid,
      { text: `ℹ️ *${label}* \`${res.target}\` sudah dalam status nonaktif.` },
      { quoted: message }
    );
  }

  return await sock.sendMessage(
    remoteJid,
    {
      text:
        `🔒 *${label}* \`${res.target}\` berhasil dinonaktifkan secara global (semua grup & private).\n` +
        `Owner tetap dapat menggunakan fitur ini.\n\n` +
        `Untuk mengaktifkan kembali ketik: \`${prefix}enablemenu ${res.target}\``,
    },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ["disablemenu", "enablemenu"],
  MenuCommands: "all",
  OnlyPremium: false,
  OnlyOwner: true,
};
