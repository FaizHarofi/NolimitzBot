import { getGroupMetadata } from '../../lib/cache.js';
import { getActiveUsers } from '../../lib/users.js';

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message } = messageInfo;
  if (!isGroup) return;

  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  if (!groupMetadata?.participants) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Gagal mengambil data anggota grup.' },
      { quoted: message }
    );
  }

  const participantIds = new Set();
  for (const p of groupMetadata.participants) {
    if (p.id) participantIds.add(p.id);
    if (p.phoneNumber) participantIds.add(p.phoneNumber);
  }

  // Ambil anggota grup yang aktif dalam 15 menit terakhir di bot
  const activeUsers = getActiveUsers(15 / (24 * 60)) || [];
  const onlineJids = [];

  for (const u of activeUsers) {
    const aliases = Array.isArray(u.aliases) ? u.aliases : [u.id];
    const matched = aliases.find((a) => participantIds.has(a));
    if (matched && !onlineJids.includes(matched)) {
      onlineJids.push(matched);
    }
  }

  if (!onlineJids.length) {
    return await sock.sendMessage(
      remoteJid,
      { text: 'ℹ️ Belum ada anggota grup yang terdeteksi aktif dalam 15 menit terakhir.' },
      { quoted: message }
    );
  }

  const listText = onlineJids
    .map((jid, idx) => `${idx + 1}. @${jid.split('@')[0]}`)
    .join('\n');

  await sock.sendMessage(
    remoteJid,
    {
      text: `🟢 *Anggota Aktif (15 Menit Terakhir)*\nTotal: *${onlineJids.length}*\n\n${listText}`,
      mentions: onlineJids,
    },
    { quoted: message }
  );
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['listonline', 'liston'],
  OnlyPremium: false,
  OnlyOwner: false,
};
