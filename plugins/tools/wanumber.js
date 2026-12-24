async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const pattern = String(content || '').trim().replace(/[^0-9xX]/g, '');

  if (!pattern || !/x/i.test(pattern)) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `📱 *CEK NOMOR WHATSAPP BERPOLA*\n\n` +
          `Gunakan *x* untuk angka acak (maks 15 kombinasi per cek).\n` +
          `Contoh: *${prefix}${command} 628123456789x*`,
      },
      { quoted: message }
    );
  }

  const xCount = (pattern.match(/x/gi) || []).length;
  if (xCount > 2) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Maksimal 2 huruf *x* agar tidak terlalu banyak request.' },
      { quoted: message }
    );
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  const total = Math.min(15, Math.pow(10, xCount));
  const candidates = [];
  for (let i = 0; i < total; i++) {
    const pad = String(i).padStart(xCount, '0');
    let idx = 0;
    const num = pattern.replace(/x/gi, () => pad[idx++]);
    candidates.push(num);
  }

  try {
    const results = await sock.onWhatsApp(...candidates);
    const registered = (results || []).filter((r) => r.exists).map((r) => r.jid.split('@')[0]);
    const unregistered = candidates.filter((c) => !registered.includes(c));

    await sock.sendMessage(
      remoteJid,
      {
        text:
          `📱 *HASIL CEK NOMOR (${candidates.length} dicek)*\n\n` +
          `✅ *Terdaftar (${registered.length}):*\n${registered.length ? registered.map((n) => `• wa.me/${n}`).join('\n') : '_Tidak ada_'}\n\n` +
          `❌ *Tidak Terdaftar (${unregistered.length}):*\n${unregistered.slice(0, 10).join(', ') || '_Tidak ada_'}`,
      },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengecek nomor: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['wanumber', 'searchno'],
  OnlyPremium: false,
  OnlyOwner: false,
};
