import fs from 'fs';
import path from 'path';
import axios from 'axios';
import FormData from 'form-data';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, prefix, command, type, isQuoted } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'audio' && mediaType !== 'video') {
    return await reply(m, `⚠️ Reply audio atau voice note dengan perintah *${prefix}${command}*`);
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  let mediaPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const form = new FormData();
    form.append('file', fs.createReadStream(mediaPath), {
      filename: 'audio.mp3',
      contentType: 'audio/mpeg',
    });
    form.append('sample_size', '118784');

    const res = await axios.post('https://api.doreso.com/humming', form, {
      headers: {
        ...form.getHeaders(),
        origin: 'https://www.aha-music.com',
        referer: 'https://www.aha-music.com/',
      },
      timeout: 25000,
    });

    const title = res.data?.data?.title;
    if (!title) {
      return await reply(m, '🍂 Gagal mendeteksi judul lagu dari audio tersebut.');
    }
    const artist = res.data?.data?.artists || 'Tidak Diketahui';
    const acrid = res.data?.data?.acrid || '-';
    await reply(
      m,
      `🎵 *WHAT MUSIC DETECTED*\n\n• *Title:* ${title}\n• *Artist:* ${artist}\n• *Track ID:* ${acrid}`
    );
  } catch (err) {
    await reply(m, `🍂 Gagal menghubungi server pendeteksi lagu: ${err.message}`);
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) {
      fs.unlinkSync(mediaPath);
    }
  }
}

export default {
  handle,
  Commands: ['whatmusic', 'shazam'],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
