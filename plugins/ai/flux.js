import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import { callFeatureEndpoint } from '../../lib/apiRegistry.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, remoteJid, message } = messageInfo;
  const prompt = (content || '').trim();
  if (!prompt) {
    return await reply(
      m,
      `⚠️ Masukkan prompt gambar.\nContoh: *${prefix}flux pemandangan kota futuristik*`
    );
  }

  await sock.sendMessage(remoteJid, { react: { text: '🎨', key: message.key } }).catch(() => {});

  try {
    const res = await callFeatureEndpoint('flux', { text: prompt });

    let buffer;
    if (res.type === 'buffer') {
      buffer = res.buffer;
    } else if (res.type === 'json') {
      const imgUrl = res.extracted || res.data?.url || res.data?.images?.[0] || res.data?.result;
      if (!imgUrl) {
        return await reply(m, '🍂 Gagal menghasilkan gambar dari Flux.');
      }
      const imgRes = await fetch(imgUrl);
      buffer = Buffer.from(await imgRes.arrayBuffer());
    } else {
      return await reply(m, '🍂 Gagal menghasilkan gambar dari Flux.');
    }

    await sock.sendMessage(
      remoteJid,
      { image: buffer, caption: `🎨 *Flux AI*\nPrompt: _${prompt}_` },
      { quoted: message }
    );
  } catch (err) {
    await reply(m, `🍂 Gagal menghasilkan gambar: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['flux'],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
