import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import { callFeatureEndpoint } from '../../lib/apiRegistry.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  const q = (content || '').trim();
  if (!q) {
    return await reply(m, `⚠️ Contoh: *${prefix}${command} Indonesia*`);
  }

  try {
    if (command === 'wikipedia' || command === 'wiki') {
      const res = await fetch(
        `https://id.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(q)}`,
        { headers: { 'User-Agent': 'Nolimitz-MD/1.0' } }
      );
      if (!res.ok) {
        return await reply(m, '🍂 Artikel Wikipedia tidak ditemukan.');
      }
      const json = await res.json();
      const title = json.title || q;
      const extract = json.extract || 'Tidak ada ringkasan.';
      const pageUrl = json?.content_urls?.desktop?.page || '';
      return await reply(m, `📚 *WIKIPEDIA: ${title}*\n\n${extract}\n\n🔗 ${pageUrl}`);
    }

    if (command === 'bingimage') {
      const res = await callFeatureEndpoint('bingimage', { q });
      const json = res.data || {};
      const imgUrl = res.extracted || json?.result?.[0] || json?.data?.[0];
      if (!imgUrl) {
        return await reply(m, '🍂 Gambar tidak ditemukan.');
      }
      const buf = Buffer.from(await (await fetch(imgUrl)).arrayBuffer());
      await sock.sendMessage(
        remoteJid,
        { image: buf, caption: `🖼️ *Bing Image:* ${q}` },
        { quoted: message }
      );
    }
  } catch (err) {
    await reply(m, `🍂 Gagal mencari data: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['wikipedia', 'wiki', 'bingimage'],
  MenuCommands: ['wikipedia', 'bingimage'],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
