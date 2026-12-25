async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, isQuoted, prefix, command } = messageInfo;

  if (!isGroup) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Fitur ini hanya untuk pesan di dalam grup.' },
      { quoted: message }
    );
  }

  if (!isQuoted?.id) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Reply pesan dari bot yang ingin dicek status bacanya.\nContoh: *${prefix}${command}*` },
      { quoted: message }
    );
  }

  try {
    const info = await sock.messageInfo(remoteJid, isQuoted.id);
    const receipts = Array.isArray(info) ? info : info?.userReceipt || [];

    if (!receipts.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Belum ada data read receipt untuk pesan ini (pastikan reply pesan yang dikirim bot).' },
        { quoted: message }
      );
    }

    const readBy = [];
    const deliveredTo = [];
    for (const r of receipts) {
      const jid = r.userJid || r.jid;
      if (!jid) continue;
      if (r.readTimestamp) readBy.push(jid);
      else deliveredTo.push(jid);
    }

    const mentions = [...new Set([...readBy, ...deliveredTo])];
    const readText = readBy.length
      ? readBy.map((j, i) => `${i + 1}. @${j.split('@')[0]}`).join('\n')
      : '_Belum ada_';
    const delivText = deliveredTo.length
      ? deliveredTo.map((j, i) => `${i + 1}. @${j.split('@')[0]}`).join('\n')
      : '_Tidak ada_';

    await sock.sendMessage(
      remoteJid,
      {
        text:
          `👁️ *INFO STATUS PESAN*\n\n` +
          `✅ *Dibaca (${readBy.length}):*\n${readText}\n\n` +
          `📨 *Terkirim (${deliveredTo.length}):*\n${delivText}`,
        mentions,
      },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Gagal mengambil info pesan: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['infochat'],
  OnlyPremium: false,
  OnlyOwner: false,
};
