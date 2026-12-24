import axios from 'axios';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const query = String(content || '').trim();
  if (!query) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan kata kunci gambar.\nContoh: *${prefix}${command} Borobudur*` },
      { quoted: message }
    );
  }

  try {
    const res = await axios.get('https://commons.wikimedia.org/w/api.php', {
      params: {
        action: 'query',
        generator: 'search',
        gsrsearch: `${query} filetype:bitmap`,
        gsrnamespace: 6,
        gsrlimit: 10,
        prop: 'imageinfo',
        iiprop: 'url',
        format: 'json',
      },
      headers: { 'User-Agent': 'NolimitzBot/1.0' },
      timeout: 15000,
    });

    const pages = Object.values(res.data?.query?.pages || {});
    const urls = pages
      .map((p) => p.imageinfo?.[0]?.url)
      .filter((u) => u && /\.(jpe?g|png|webp)$/i.test(u));

    if (!urls.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Gambar Wikimedia untuk *${query}* tidak ditemukan.` },
        { quoted: message }
      );
    }

    const picked = urls[Math.floor(Math.random() * urls.length)];
    const imgRes = await axios.get(picked, { responseType: 'arraybuffer', timeout: 15000 });
    await sock.sendMessage(
      remoteJid,
      { image: Buffer.from(imgRes.data), caption: `🖼️ *Wikimedia Commons:* ${query}` },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mencari di Wikimedia: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['wikimedia'],
  OnlyPremium: false,
  OnlyOwner: false,
};
