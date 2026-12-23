import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import { sendImageAsSticker } from '../../lib/exif.js';
import { callFeatureEndpoint } from '../../lib/apiRegistry.js';
import config from '../../config.js';

async function handle(sock, messageInfo) {
  const { m, content, isQuoted, remoteJid, message } = messageInfo;
  const text = (content || '').trim() || (isQuoted?.text || '').trim();
  if (!text) {
    return await reply(m, '⚠️ Masukkan teks atau reply pesan teks!');
  }

  await sock.sendMessage(remoteJid, { react: { text: '🕒', key: message.key } }).catch(() => {});

  try {
    const res = await callFeatureEndpoint('brathd', { text });
    const buf =
      res.type === 'buffer'
        ? res.buffer
        : Buffer.from(await (await fetch(res.extracted || res.data?.url || res.data?.result)).arrayBuffer());
    await sendImageAsSticker(
      sock,
      remoteJid,
      buf,
      { packname: config.sticker_packname, author: config.sticker_author },
      message
    );
    await sock.sendMessage(remoteJid, { react: { text: '✅', key: message.key } }).catch(() => {});
  } catch (err) {
    await reply(m, `🍂 Gagal membuat BratHD: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['brathd'],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
