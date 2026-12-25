import mess from '../../strings.js';
import { getGroupMetadata } from '../../lib/cache.js';
import { isOwner } from '../../lib/users.js';

const DURATIONS = {
  off: 0,
  mati: 0,
  '24j': 86400,
  '24h': 86400,
  '1d': 86400,
  '7h': 604800,
  '7d': 604800,
  '90h': 7776000,
  '90d': 7776000,
};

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

  const arg = String(content || '').trim().toLowerCase();
  if (!(arg in DURATIONS)) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `⏳ *Pesan Sementara Grup*\n\n` +
          `Format: *${prefix}${command} <durasi>*\n` +
          `Pilihan: *off* | *24j* | *7h* | *90h*\n` +
          `Contoh: *${prefix}${command} 24j*`,
      },
      { quoted: message }
    );
  }

  try {
    await sock.groupToggleEphemeral(remoteJid, DURATIONS[arg]);
    const label = arg === 'off' || arg === 'mati' ? 'dimatikan' : `diaktifkan (*${arg}*)`;
    await sock.sendMessage(
      remoteJid,
      { text: `✅ Pesan sementara grup berhasil ${label}.` },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengatur pesan sementara: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['ephemeral', 'disappearing'],
  OnlyPremium: false,
  OnlyOwner: false,
};
