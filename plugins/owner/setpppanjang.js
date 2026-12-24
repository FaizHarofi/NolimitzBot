import fs from 'fs';
import path from 'path';
import { Jimp } from 'jimp';
import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';

async function generateFullProfile(buffer) {
  const jimp = await Jimp.read(buffer);
  const min = jimp.bitmap.width;
  const max = jimp.bitmap.height;
  const cropped = jimp.crop({ x: 0, y: 0, w: min, h: max });
  const scaled = cropped.scaleToFit({ w: 720, h: 720 });
  return await scaled.getBuffer('image/jpeg');
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, isQuoted, type, prefix, command } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;

  if (mediaType !== 'image') {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Kirim atau reply gambar dengan *${prefix}${command}* untuk mengatur PP bot full tanpa crop.` },
      { quoted: message }
    );
  }

  let mediaPath;
  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const buffer = fs.readFileSync(mediaPath);
    const img = await generateFullProfile(buffer);

    const botJid = sock.user?.id?.split(':')[0] + '@s.whatsapp.net';
    await sock.query({
      tag: 'iq',
      attrs: {
        to: botJid,
        type: 'set',
        xmlns: 'w:profile:picture',
      },
      content: [
        {
          tag: 'picture',
          attrs: { type: 'image' },
          content: img,
        },
      ],
    });

    await sock.sendMessage(
      remoteJid,
      { text: '✅ Foto profil bot berhasil diperbarui (mode full/no-crop)!' },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengubah PP bot: ${err?.message || err}` },
      { quoted: message }
    );
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
  }
}

export default {
  handle,
  Commands: ['setpppanjang', 'setppbotfull'],
  OnlyPremium: false,
  OnlyOwner: true,
};
