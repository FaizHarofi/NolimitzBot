import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';

const HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 15; SM-F958) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
};

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  const q = (content || '').trim();
  if (!q) {
    return await reply(m, `⚠️ Masukkan URL/query!\nContoh: *${prefix}${command} https://...*`);
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  try {
    if (command === 'videy') {
      const id = (q.split('id=')[1] || '').split('&')[0].trim();
      if (!id) {
        return await reply(
          m,
          `⚠️ URL Videy harus memiliki parameter \`id=\`.\nContoh: *${prefix}videy https://videy.co/v?id=4F2uO7k21*`
        );
      }
      const res = await fetch(`https://cdn.videy.co/${id}.mp4`, { headers: HEADERS });
      const buf = Buffer.from(await res.arrayBuffer());
      return await sock.sendMessage(
        remoteJid,
        { video: buf, mimetype: 'video/mp4', caption: `✅ *Videy Downloader*\nID: \`${id}\`` },
        { quoted: message }
      );
    }

    if (!/^https?:\/\//i.test(q)) {
      return await reply(m, '❌ URL tidak valid (harus diawali `https://`).');
    }

    const res = await fetch('https://downr.org/.netlify/functions/download', {
      method: 'POST',
      headers: {
        ...HEADERS,
        'Content-Type': 'application/json',
        origin: 'https://downr.org',
        referer: 'https://downr.org/',
      },
      body: JSON.stringify({ url: q }),
    });
    const data = await res.json();
    const first = data?.medias?.[0];
    if (!first?.url) {
      return await reply(m, '❌ Media tidak ditemukan dari URL tersebut.');
    }

    const ext = (first.extension || 'mp4').toLowerCase();
    const title = data.title || '-';
    const caption = `✅ *Download Berhasil (${command})*\n📌 Judul: ${title}\n📎 Format: ${ext.toUpperCase()}`;

    const mediaRes = await fetch(first.url, { headers: HEADERS });
    const buf = Buffer.from(await mediaRes.arrayBuffer());

    if (['mp3', 'm4a', 'ogg'].includes(ext)) {
      await sock.sendMessage(
        remoteJid,
        { audio: buf, mimetype: 'audio/mpeg' },
        { quoted: message }
      );
    } else if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
      await sock.sendMessage(
        remoteJid,
        { image: buf, caption },
        { quoted: message }
      );
    } else if (['mp4', 'mov', 'webm'].includes(ext)) {
      await sock.sendMessage(
        remoteJid,
        { video: buf, mimetype: 'video/mp4', caption },
        { quoted: message }
      );
    } else {
      await sock.sendMessage(
        remoteJid,
        { document: buf, fileName: `download.${ext}`, mimetype: 'application/octet-stream', caption },
        { quoted: message }
      );
    }
  } catch (err) {
    await reply(m, `❌ Gagal memproses media: ${err.message}`);
  }
}

export default {
  handle,
  Commands: [
    'aio', 'videy', 'terabox', 'threads', 'douyin', 'blibili', 'sfile',
    'soundcloud', 'mediafire', 'gdrive', 'cocofun', 'snackvideo', 'apk', 'apkdl',
  ],
  MenuCommands: [
    'aio', 'videy', 'terabox', 'threads', 'douyin', 'blibili', 'sfile',
    'soundcloud', 'mediafire', 'gdrive', 'cocofun', 'snackvideo', 'apk',
  ],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
