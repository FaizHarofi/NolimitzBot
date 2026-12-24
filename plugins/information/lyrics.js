import axios from 'axios';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const query = String(content || '').trim();
  if (!query) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan judul lagu.\nContoh: *${prefix}${command} Numb Linkin Park*` },
      { quoted: message }
    );
  }

  try {
    const res = await axios.get('https://lrclib.net/api/search', {
      params: { q: query },
      timeout: 15000,
    });
    const list = Array.isArray(res.data) ? res.data : [];
    const hit = list.find((x) => x.plainLyrics) || list[0];
    if (!hit || !hit.plainLyrics) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Lirik untuk *${query}* tidak ditemukan.` },
        { quoted: message }
      );
    }

    const text =
      `🎵 *${hit.trackName}* — ${hit.artistName}\n\n` +
      hit.plainLyrics.slice(0, 3500);
    await sock.sendMessage(remoteJid, { text }, { quoted: message });
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mencari lirik: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['lyrics', 'lirik'],
  OnlyPremium: false,
  OnlyOwner: false,
};
