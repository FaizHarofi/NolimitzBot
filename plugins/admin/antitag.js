import mess from '../../strings.js';
import { getGroupMetadata } from '../../lib/cache.js';
import { getSetting, setSetting } from '../../lib/database.js';
import { isOwner } from '../../lib/users.js';

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, sender, senderLid, content, prefix, command } = messageInfo;
  if (!isGroup) return;

  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  if (!groupMetadata?.participants) return;

  const isAdmin = groupMetadata.participants.some(
    (p) => (p.phoneNumber === sender || p.id === senderLid) && p.admin
  );
  if (!isAdmin && !isOwner(senderLid) && !isOwner(sender)) {
    return await sock.sendMessage(remoteJid, { text: mess.general.isAdmin }, { quoted: message });
  }

  const key = `antitag:${remoteJid}`;
  const arg = String(content || '').trim().toLowerCase();
  if (!['on', 'off'].includes(arg)) {
    const current = getSetting(key, 'off');
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `🚫 *Anti-Tag Massal (Grup)*\n` +
          `Menghapus pesan non-admin yang men-tag >= 5 member sekaligus.\n` +
          `Format: *${prefix}${command} on | off*\n` +
          `Status saat ini: *${current}*`,
      },
      { quoted: message }
    );
  }

  setSetting(key, arg);
  await sock.sendMessage(
    remoteJid,
    { text: `✅ *Anti-Tag Massal* di grup ini berhasil diatur ke *${arg}*.` },
    { quoted: message }
  );
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['antitag'],
  OnlyPremium: false,
  OnlyOwner: false,
};
