import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

function getSudoList() {
  try {
    const parsed = JSON.parse(getSetting('sudo_list', '[]'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeNum(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

async function handle(sock, messageInfo) {
  const { m, content, mentionedJid, isQuoted, prefix, command } = messageInfo;
  const parts = String(content || '').trim().split(/\s+/).filter(Boolean);
  const sub = (parts[0] || '').toLowerCase();

  if (sub === 'list' || !sub) {
    const list = getSudoList();
    if (!list.length) {
      return await reply(
        m,
        `ℹ️ Daftar *SUDO* masih kosong.\nGunakan: *${prefix}${command} add 628xxx* atau *${prefix}${command} del 628xxx*`
      );
    }
    return await reply(
      m,
      `👑 *DAFTAR SUDO (${list.length})*\n\n` + list.map((n, i) => `${i + 1}. ${n}`).join('\n')
    );
  }

  const targetRaw =
    mentionedJid?.[0] ||
    isQuoted?.sender ||
    parts[1] ||
    '';
  const num = normalizeNum(targetRaw);
  if (!num) {
    return await reply(
      m,
      `⚠️ Masukkan nomor, tag, atau reply target.\nContoh: *${prefix}${command} ${sub} 628xxx*`
    );
  }

  const list = getSudoList();
  if (sub === 'add') {
    if (list.includes(num)) {
      return await reply(m, `ℹ️ *${num}* sudah ada di daftar SUDO.`);
    }
    list.push(num);
    setSetting('sudo_list', JSON.stringify(list));
    return await reply(m, `✅ *${num}* berhasil ditambahkan ke daftar SUDO.`);
  }

  if (sub === 'del' || sub === 'remove') {
    const next = list.filter((x) => x !== num);
    if (next.length === list.length) {
      return await reply(m, `ℹ️ *${num}* tidak ada di daftar SUDO.`);
    }
    setSetting('sudo_list', JSON.stringify(next));
    return await reply(m, `✅ *${num}* berhasil dihapus dari daftar SUDO.`);
  }

  await reply(m, `⚠️ Subcommand tidak dikenal. Gunakan: *add*, *del*, atau *list*.`);
}

export default {
  handle,
  Commands: ['sudo'],
  OnlyPremium: false,
  OnlyOwner: true,
};
