import {
  getAnonPartner,
  startAnonMatch,
  stopAnonMatch,
} from '../../lib/anonymousStore.js';

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, prefix, command, sender } = messageInfo;

  if (isGroup) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Anonymous Chat hanya bisa dipakai di *chat pribadi* dengan bot.' },
      { quoted: message }
    );
  }

  if (command === 'stopanon' || command === 'leaveanon') {
    const partner = stopAnonMatch(remoteJid);
    if (!partner) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Kamu sedang tidak berada di room Anonymous Chat.' },
        { quoted: message }
      );
    }
    await sock.sendMessage(remoteJid, { text: '🛑 Kamu keluar dari Anonymous Chat.' }, { quoted: message });
    await sock.sendMessage(partner, { text: 'ℹ️ Partner kamu telah meninggalkan obrolan.' }).catch(() => {});
    return;
  }

  if (command === 'sendprofile') {
    const partner = getAnonPartner(remoteJid);
    if (!partner) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Kamu belum terhubung dengan partner.' },
        { quoted: message }
      );
    }
    const num = (sender || remoteJid).split('@')[0];
    await sock.sendMessage(partner, { text: `📇 Partner mengirimkan profilnya: wa.me/${num}` });
    return await sock.sendMessage(remoteJid, { text: '✅ Profilmu sudah dikirim ke partner.' }, { quoted: message });
  }

  if (command === 'nextanon') {
    const oldPartner = stopAnonMatch(remoteJid);
    if (oldPartner) {
      await sock.sendMessage(oldPartner, { text: 'ℹ️ Partner kamu mencari obrolan baru.' }).catch(() => {});
    }
  }

  const res = startAnonMatch(remoteJid);
  if (res.status === 'already_paired') {
    return await sock.sendMessage(
      remoteJid,
      { text: `💬 Kamu sudah terhubung dengan partner. Ketik *${prefix}nextanon* untuk ganti atau *${prefix}stopanon* untuk berhenti.` },
      { quoted: message }
    );
  }

  if (res.status === 'waiting') {
    return await sock.sendMessage(
      remoteJid,
      { text: `🔎 Menunggu partner Anonymous Chat... Ketik *${prefix}stopanon* jika ingin membatalkan.` },
      { quoted: message }
    );
  }

  await sock.sendMessage(
    remoteJid,
    { text: `✅ Partner ditemukan! Silakan mulai mengobrol.\nKetik *${prefix}nextanon* untuk ganti partner atau *${prefix}stopanon* untuk keluar.` },
    { quoted: message }
  );
  await sock.sendMessage(
    res.partner,
    { text: `✅ Partner ditemukan! Silakan mulai mengobrol.\nKetik *${prefix}nextanon* untuk ganti partner atau *${prefix}stopanon* untuk keluar.` }
  ).catch(() => {});
}

export default {
  handle,
  Commands: ['anonymouschat', 'anon', 'nextanon', 'stopanon', 'leaveanon', 'sendprofile'],
  MenuCommands: ['anonymouschat', 'nextanon', 'stopanon', 'sendprofile'],
  OnlyPremium: false,
  OnlyOwner: false,
};
