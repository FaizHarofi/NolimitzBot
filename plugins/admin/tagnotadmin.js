import mess from '../../strings.js';
import { getGroupMetadata } from '../../lib/cache.js';
import { isOwner } from '../../lib/users.js';

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, sender, senderLid, content } = messageInfo;
  if (!isGroup) return;

  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  if (!groupMetadata?.participants) return;

  const isAdmin = groupMetadata.participants.some(
    (p) => (p.phoneNumber === sender || p.id === senderLid) && p.admin
  );
  if (!isAdmin && !isOwner(senderLid) && !isOwner(sender)) {
    return await sock.sendMessage(remoteJid, { text: mess.general.isAdmin }, { quoted: message });
  }

  const nonAdmins = groupMetadata.participants.filter((p) => !p.admin).map((p) => p.id);
  if (!nonAdmins.length) {
    return await sock.sendMessage(
      remoteJid,
      { text: 'ℹ️ Semua anggota di grup ini adalah admin.' },
      { quoted: message }
    );
  }

  const teks = String(content || '📢 Pengumuman untuk seluruh member!').trim();
  await sock.sendMessage(
    remoteJid,
    { text: teks, mentions: nonAdmins },
    { quoted: message }
  );
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['tagnotadmin'],
  OnlyPremium: false,
  OnlyOwner: false,
};
