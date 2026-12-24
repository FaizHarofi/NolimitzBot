const VOWEL_MAP = {
  halah: 'a',
  hilih: 'i',
  huluh: 'u',
  heleh: 'e',
  holoh: 'o',
};

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, prefix, command } = messageInfo;
  const teks =
    String(content || '').trim() ||
    String(isQuoted?.text || isQuoted?.content?.caption || '').trim();

  if (!teks) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan teks!\nContoh: *${prefix}${command} aku lagi makan nasi*` },
      { quoted: message }
    );
  }

  const targetVowel = VOWEL_MAP[command] || 'i';
  const result = teks
    .replace(/[aiueo]/g, targetVowel)
    .replace(/[AIUEO]/g, targetVowel.toUpperCase());

  await sock.sendMessage(remoteJid, { text: result }, { quoted: message });
}

export default {
  handle,
  Commands: Object.keys(VOWEL_MAP),
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
