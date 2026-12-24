import fs from 'fs';
import path from 'path';
import fetch from 'node-fetch';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';
import { uploadImageFile } from '../../lib/uploader.js';

const MAKER_STYLES = [
  'tohitam', 'hitamkan', 'tobotak', 'tochibi', 'tofunk', 'tofigura', 'tofigurav2', 'tofigurav3',
  'toghibli', 'tohijab', 'tojapanese', 'tojepang', 'tokacamata', 'tokamboja', 'tolego', 'toliquor',
  'tomaid', 'tomirror', 'tomoai', 'tomonyet', 'topacar', 'topeci', 'topiramida', 'toputih',
  'toreal', 'toroblox', 'toroh', 'totato', 'totua', 'tounderground', 'toviking', 'tozombie',
];

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, prefix, command, type, isQuoted } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'image') {
    return await reply(m, `⚠️ Kirim/reply gambar dengan *${prefix}${command}*`);
  }

  await sock.sendMessage(remoteJid, { react: { text: '✨', key: message.key } }).catch(() => {});

  const endpoint = command === 'hitamkan' ? 'tohitam' : command;
  let mediaPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const uploadedUrl = await uploadImageFile(mediaPath);
    if (!uploadedUrl) {
      return await reply(m, '🍂 Gagal mengunggah gambar ke server sementara.');
    }

    const res = await fetch(`https://api-faa.my.id/faa/${endpoint}?url=${encodeURIComponent(uploadedUrl)}`);
    if (!res.ok) {
      return await reply(m, '❌ Server maker sedang sibuk/error.');
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await sock.sendMessage(
      remoteJid,
      { image: buf, caption: `✨ Hasil *${prefix}${command}*` },
      { quoted: message }
    );
  } catch (err) {
    await reply(m, `🍂 Gagal memproses gambar: ${err.message}`);
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) {
      fs.unlinkSync(mediaPath);
    }
  }
}

export default {
  handle,
  Commands: MAKER_STYLES,
  MenuCommands: [
    'tohitam', 'tobotak', 'tochibi', 'tofunk', 'tofigura', 'tofigurav2', 'tofigurav3',
    'toghibli', 'tohijab', 'tojapanese', 'tojepang', 'tokacamata', 'tokamboja', 'tolego',
    'toliquor', 'tomaid', 'tomirror', 'tomoai', 'tomonyet', 'topacar', 'topeci',
    'topiramida', 'toputih', 'toreal', 'toroblox', 'toroh', 'totato', 'totua',
    'tounderground', 'toviking', 'tozombie',
  ],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
