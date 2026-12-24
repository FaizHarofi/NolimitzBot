import fs from 'fs';
import path from 'path';
import fetch from 'node-fetch';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';
import { uploadImageFile } from '../../lib/uploader.js';
import { callFeatureEndpoint } from '../../lib/apiRegistry.js';

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, prefix, command, content, type, isQuoted } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'image') {
    return await reply(m, `⚠️ Kirim/reply gambar dengan *${prefix}${command}* [prompt]`);
  }

  const prompt = (content || '').trim();
  if (command !== 'enhance' && !prompt) {
    return await reply(
      m,
      `⚠️ Sertakan prompt edit.\nContoh: *${prefix}${command} ubah rambut jadi biru*`
    );
  }

  await sock.sendMessage(remoteJid, { react: { text: '✨', key: message.key } }).catch(() => {});

  let mediaPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const uploadedUrl = await uploadImageFile(mediaPath);
    if (!uploadedUrl) {
      return await reply(m, '🍂 Gagal mengunggah gambar ke server sementara.');
    }

    const res = await callFeatureEndpoint(command, { url: uploadedUrl, prompt });
    let buf;
    if (res.type === 'buffer') {
      buf = res.buffer;
    } else if (res.type === 'json') {
      const imgUrl = res.extracted || res.data?.url || res.data?.result || res.data?.data?.url;
      if (!imgUrl) return await reply(m, '❌ Server tidak mengembalikan gambar.');
      buf = Buffer.from(await (await fetch(imgUrl)).arrayBuffer());
    } else {
      return await reply(m, '❌ Format respons server tidak didukung.');
    }

    const caption =
      command === 'enhance'
        ? '✨ *AI Enhance selesai*'
        : `✨ *Hasil ${command}*\nPrompt: _${prompt}_`;
    await sock.sendMessage(remoteJid, { image: buf, caption }, { quoted: message });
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
  Commands: ['editimg', 'edithair', 'img2img', 'enhance'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
