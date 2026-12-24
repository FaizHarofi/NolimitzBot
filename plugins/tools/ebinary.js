async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, prefix, command } = messageInfo;
  const teks =
    String(content || '').trim() ||
    String(isQuoted?.text || isQuoted?.content?.caption || '').trim();

  if (!teks) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `⚠️ Masukkan atau reply teks.\n` +
          `• *${prefix}ebinary halo* (teks -> biner)\n` +
          `• *${prefix}dbinary 01101000 01100001* (biner -> teks)`,
      },
      { quoted: message }
    );
  }

  if (command === 'ebinary') {
    const bin = Array.from(Buffer.from(teks, 'utf-8'))
      .map((b) => b.toString(2).padStart(8, '0'))
      .join(' ');
    return await sock.sendMessage(remoteJid, { text: bin }, { quoted: message });
  }

  const bits = teks.split(/\s+/).filter(Boolean);
  if (!bits.every((b) => /^[01]{1,8}$/.test(b))) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Format biner tidak valid (hanya 0 dan 1, pisahkan dengan spasi).' },
      { quoted: message }
    );
  }

  const decoded = Buffer.from(bits.map((b) => parseInt(b, 2))).toString('utf-8');
  await sock.sendMessage(remoteJid, { text: decoded }, { quoted: message });
}

export default {
  handle,
  Commands: ['ebinary', 'dbinary'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
