import fs from 'fs';
import path from 'path';
import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, type, prefix, command } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;

  if (!['image', 'video'].includes(mediaType)) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Kirim atau reply gambar/video dengan *${prefix}${command}*` },
      { quoted: message }
    );
  }

  let mediaPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const buffer = fs.readFileSync(mediaPath);
    const caption = String(content || isQuoted?.content?.caption || '').trim();

    await sock.sendMessage(
      remoteJid,
      mediaType === 'video'
        ? { video: buffer, caption, viewOnce: true }
        : { image: buffer, caption, viewOnce: true },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengirim view once: ${err?.message || err}` },
      { quoted: message }
    );
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
  }
}

export default {
  handle,
  Commands: ['toonce'],
  OnlyPremium: false,
  OnlyOwner: false,
};
