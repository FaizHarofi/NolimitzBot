import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';

const execFileAsync = promisify(execFile);

async function handle(sock, messageInfo) {
  const { m, content, prefix, remoteJid, message, type, isQuoted } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'image') {
    return await reply(
      m,
      `⚠️ Kirim/reply gambar dengan *${prefix}compress [kualitas 5-95]*`
    );
  }

  const quality = Math.min(95, Math.max(5, parseInt(content, 10) || 35));
  const qscale = Math.max(2, Math.min(31, Math.round(((100 - quality) / 100) * 29 + 2)));

  let mediaPath;
  let outPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    outPath = `${mediaPath}.compressed.jpg`;
    const origKb = (fs.statSync(mediaPath).size / 1024).toFixed(1);

    await execFileAsync('ffmpeg', ['-y', '-i', mediaPath, '-q:v', String(qscale), outPath]);
    const buf = fs.readFileSync(outPath);
    const newKb = (buf.length / 1024).toFixed(1);

    await sock.sendMessage(
      remoteJid,
      {
        image: buf,
        caption: `✅ Kompresi selesai (quality ${quality})\n• Asli: ${origKb} KB\n• Hasil: ${newKb} KB`,
      },
      { quoted: message }
    );
  } catch (err) {
    await reply(m, `🍂 Gagal mengompres gambar: ${err.message}`);
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
    if (outPath && fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
}

export default {
  handle,
  Commands: ['compress', 'kompres'],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
