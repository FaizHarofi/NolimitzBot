import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import { sendImageAsSticker } from '../../lib/exif.js';
import config from '../../config.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  const q = (content || '').trim();
  if (!q) {
    return await reply(m, `⚠️ Contoh: *${prefix}${command} lucu*`);
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  try {
    const searchRes = await fetch('https://getstickerpack.com/api/v1/stickerdb/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q, page: 1 }),
    });
    const searchJson = await searchRes.json();
    const first = searchJson?.data?.[0];
    if (!first?.slug) {
      return await reply(m, '🍂 Sticker pack tidak ditemukan.');
    }

    const detailRes = await fetch(
      `https://getstickerpack.com/api/v1/stickerdb/stickers/${first.slug}`
    );
    const detailJson = await detailRes.json();
    const images = detailJson?.data?.images || [];
    if (!images.length) {
      return await reply(m, '🍂 Pack kosong.');
    }

    await reply(m, `📦 Mengirim hingga 5 stiker dari pack *${first.title || q}*...`);

    for (const item of images.slice(0, 5)) {
      if (!item?.url) continue;
      try {
        const imgRes = await fetch(`https://s3.getstickerpack.com/${item.url}`);
        const buf = Buffer.from(await imgRes.arrayBuffer());
        await sendImageAsSticker(
          sock,
          remoteJid,
          buf,
          { packname: config.sticker_packname, author: config.sticker_author },
          message
        );
      } catch {}
    }
  } catch (err) {
    await reply(m, `🍂 Gagal mencari sticker pack: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['stickerpack', 'stickerly'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
