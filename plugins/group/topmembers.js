import { getTotalChatPerGroup } from '../../lib/totalchat.js';
import { getGroupMetadata, nomorDari } from '../../lib/cache.js';

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message } = messageInfo;
  if (!isGroup) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Fitur ini hanya dapat digunakan di dalam grup.' },
      { quoted: message }
    );
  }

  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  const participants = groupMetadata?.participants || [];
  if (!participants.length) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Gagal mengambil data anggota grup.' },
      { quoted: message }
    );
  }

  const totalChatData = await getTotalChatPerGroup(remoteJid);
  const ranked = participants
    .map((p) => {
      const keys = new Set([nomorDari(p.phoneNumber), nomorDari(p.id)].filter(Boolean));
      let count = 0;
      for (const k of keys) count += totalChatData[k] || 0;
      return { jid: p.id, count };
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  if (!ranked.length) {
    return await sock.sendMessage(
      remoteJid,
      { text: 'ℹ️ Belum ada statistik chat tercatat di grup ini.' },
      { quoted: message }
    );
  }

  const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
  const lines = ranked
    .map((r, i) => `${medals[i] || `${i + 1}.`} @${r.jid.split('@')[0]} — *${r.count} chat*`)
    .join('\n');

  await sock.sendMessage(
    remoteJid,
    {
      text: `🏆 *TOP 5 MEMBER PALING AKTIF*\n\n${lines}`,
      mentions: ranked.map((r) => r.jid),
    },
    { quoted: message }
  );
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['topmembers'],
  OnlyPremium: false,
  OnlyOwner: false,
};
