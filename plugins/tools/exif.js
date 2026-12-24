import fs from 'fs';
import path from 'path';
import webp from 'node-webpmux';
import { downloadQuotedMedia } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { remoteJid, message, isQuoted, prefix, command } = messageInfo;

  if (isQuoted?.type !== 'sticker') {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Reply sebuah stiker untuk melihat metadata EXIF-nya.\nContoh: *${prefix}${command}*` },
      { quoted: message }
    );
  }

  let mediaPath;
  try {
    const media = await downloadQuotedMedia(message);
    mediaPath = path.join('tmp', media);
    const img = new webp.Image();
    await img.load(mediaPath);

    if (!img.exif) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Stiker ini tidak memiliki metadata EXIF.' },
        { quoted: message }
      );
    }

    const rawExif = img.exif.toString('utf-8');
    const jsonStart = rawExif.indexOf('{');
    if (jsonStart === -1) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Metadata EXIF tidak berisi JSON.' },
        { quoted: message }
      );
    }

    const meta = JSON.parse(rawExif.slice(jsonStart));
    await sock.sendMessage(
      remoteJid,
      {
        text:
          `🏷️ *METADATA EXIF STIKER*\n\n` +
          `• *Packname:* ${meta['sticker-pack-name'] || '-'}\n` +
          `• *Author:* ${meta['sticker-pack-publisher'] || '-'}\n` +
          `• *Pack ID:* ${meta['sticker-pack-id'] || '-'}\n` +
          `• *Emojis:* ${Array.isArray(meta.emojis) ? meta.emojis.join(' ') : '-'}`,
      },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal membaca EXIF stiker: ${err?.message || err}` },
      { quoted: message }
    );
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
  }
}

export default {
  handle,
  Commands: ['exif'],
  OnlyPremium: false,
  OnlyOwner: false,
};
