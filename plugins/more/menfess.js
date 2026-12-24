import {
  getMenfessSession,
  setMenfessPair,
  clearMenfessPair,
} from '../../lib/menfessStore.js';

function normalizeWaJid(raw) {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits || digits.length < 8) return null;
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
  return `${normalized}@s.whatsapp.net`;
}

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, content, prefix, command, sender } = messageInfo;

  if (isGroup) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Fitur *menfess* hanya bisa digunakan di *chat pribadi* dengan bot.' },
      { quoted: message }
    );
  }

  if (command === 'stopmenfess' || command === 'tolakmenfess') {
    const active = clearMenfessPair(remoteJid);
    if (!active) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Kamu sedang tidak berada dalam sesi menfess.' },
        { quoted: message }
      );
    }
    await sock.sendMessage(
      remoteJid,
      { text: '✅ Sesi *menfess* dihentikan.' },
      { quoted: message }
    );
    if (active.partnerJid) {
      await sock
        .sendMessage(active.partnerJid, {
          text: 'ℹ️ Lawan bicara telah mengakhiri sesi *menfess*.',
        })
        .catch(() => {});
    }
    return;
  }

  if (getMenfessSession(remoteJid)) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Kamu masih punya sesi menfess aktif. Ketik *${prefix}stopmenfess* untuk mengakhiri.` },
      { quoted: message }
    );
  }

  const raw = String(content || '').trim();
  const sepIdx = raw.search(/[|,]/);
  if (sepIdx === -1) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `💌 *MENFESS ANONIM*\n\n` +
          `Format: *${prefix}${command} nomor | pesan*\n` +
          `Contoh: *${prefix}${command} 628123456789 | Hai, semangat ya hari ini!*\n\n` +
          `_(Opsional: *${prefix}${command} nomor | nama samaran | pesan*)_`,
      },
      { quoted: message }
    );
  }

  const parts = raw.split(/[|,]/).map((s) => s.trim());
  const targetJid = normalizeWaJid(parts[0]);
  if (!targetJid) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Nomor tujuan tidak valid. Gunakan awalan 628xxx atau 08xxx.' },
      { quoted: message }
    );
  }

  if (targetJid === sender || targetJid === remoteJid) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Tidak bisa mengirim menfess ke nomor sendiri.' },
      { quoted: message }
    );
  }

  const alias = parts.length >= 3 ? parts[1] || 'Seseorang' : 'Seseorang';
  const isiPesan = parts.length >= 3 ? parts.slice(2).join(' | ') : parts.slice(1).join(' | ');

  if (!isiPesan) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Isi pesan menfess tidak boleh kosong.' },
      { quoted: message }
    );
  }

  if (getMenfessSession(targetJid)) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Penerima sedang berada dalam sesi menfess lain. Coba lagi nanti.' },
      { quoted: message }
    );
  }

  try {
    await sock.sendMessage(targetJid, {
      text:
        `💌 *Ada Menfess Baru Untukmu!*\n\n` +
        `• *Dari:* ${alias}\n` +
        `• *Pesan:* ${isiPesan}\n\n` +
        `_Balas chat ini untuk mengobrol anonim dengan pengirim, atau ketik *${prefix}stopmenfess* untuk berhenti._`,
    });

    setMenfessPair(remoteJid, targetJid, { alias });

    await sock.sendMessage(
      remoteJid,
      {
        text:
          `✅ *Menfess terkirim!*\n` +
          `Balasan dari penerima akan diteruskan ke sini. Ketik *${prefix}stopmenfess* kapan saja untuk mengakhiri sesi.`,
      },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengirim menfess: ${err?.message || 'nomor tidak terdaftar di WhatsApp'}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['menfess', 'confess', 'stopmenfess', 'tolakmenfess'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
