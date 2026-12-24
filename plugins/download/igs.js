import axios from 'axios';
import btch from 'btch-downloader';
import { Sticker, StickerTypes } from 'wa-sticker-formatter';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const url = String(content || '').trim();

  if (!url || !/instagram\.com/i.test(url)) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan link postingan/reels Instagram.\nContoh: *${prefix}${command} https://www.instagram.com/p/...*` },
      { quoted: message }
    );
  }

  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
    const res = await btch.igdl(url);
    const items = Array.isArray(res) ? res : res?.result || (res?.url ? [res] : []);
    const first = items[0];
    const mediaUrl = first?.url || first;

    if (typeof mediaUrl !== 'string' || !mediaUrl.startsWith('http')) {
      return await sock.sendMessage(
        remoteJid,
        { text: '❌ Media Instagram tidak ditemukan atau akun bersifat private.' },
        { quoted: message }
      );
    }

    const mediaRes = await axios.get(mediaUrl, { responseType: 'arraybuffer', timeout: 25000 });
    const sticker = new Sticker(Buffer.from(mediaRes.data), {
      pack: 'NolimitzBot',
      author: 'igs',
      type: StickerTypes.CROPPED,
      quality: 75,
    });

    await sock.sendMessage(remoteJid, { sticker: await sticker.toBuffer() }, { quoted: message });
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal membuat stiker IG: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['igs'],
  OnlyPremium: false,
  OnlyOwner: false,
};
