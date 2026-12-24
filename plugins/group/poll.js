async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const parts = String(content || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length < 3) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `📊 *BUAT POLLING WHATSAPP*\n\n` +
          `Format: *${prefix}${command} Pertanyaan | Opsi 1 | Opsi 2 | ...*\n` +
          `Contoh: *${prefix}${command} Makan apa siang ini? | Bakso | Mie Ayam | Nasi Padang*`,
      },
      { quoted: message }
    );
  }

  const name = parts[0];
  const values = parts.slice(1, 13);

  await sock.sendMessage(
    remoteJid,
    {
      poll: {
        name,
        values,
        selectableCount: 1,
      },
    },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ['poll'],
  OnlyPremium: false,
  OnlyOwner: false,
};
