import fs from 'fs';
import path from 'path';
import axios from 'axios';
import FormData from 'form-data';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, prefix, type, isQuoted } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'image') {
    return await reply(m, `⚠️ Kirim atau reply gambar dengan *${prefix}imgprompt*`);
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  let mediaPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const form = new FormData();
    form.append('file', fs.createReadStream(mediaPath), {
      filename: 'img.jpg',
      contentType: 'image/jpeg',
    });

    const res = await axios.post('https://be.neuralframes.com/clip_interrogate/', form, {
      headers: {
        ...form.getHeaders(),
        Referer: 'https://www.neuralframes.com/tools/image-to-prompt',
      },
      timeout: 30000,
    });
    const prompt = res.data?.caption || res.data?.prompt;
    if (!prompt) {
      return await reply(m, '🍂 Tidak ada prompt ditemukan.');
    }
    await reply(m, `📝 *IMAGE TO PROMPT*\n\n\`${prompt}\``);
  } catch (err) {
    await reply(m, `🍂 Gagal menganalisis gambar: ${err.message}`);
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) {
      fs.unlinkSync(mediaPath);
    }
  }
}

export default {
  handle,
  Commands: ['imgprompt'],
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
