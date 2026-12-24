import fs from 'fs/promises';
import path from 'path';
import { getVoiceBuffer } from '../../lib/ttsVoice.js';
import { convertAudioToOpus, generateUniqueFilename } from '../../lib/utils.js';

async function toOpus(buffer) {
  const inputPath = path.join(process.cwd(), generateUniqueFilename('mp3'));
  let outputPath = null;
  try {
    await fs.writeFile(inputPath, buffer);
    outputPath = await convertAudioToOpus(inputPath);
    return await fs.readFile(outputPath);
  } catch {
    return buffer;
  } finally {
    await Promise.all([
      fs.unlink(inputPath).catch(() => {}),
      outputPath ? fs.unlink(outputPath).catch(() => {}) : Promise.resolve(),
    ]);
  }
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, prefix, command } = messageInfo;
  const teks =
    String(content || '').trim() ||
    String(isQuoted?.text || isQuoted?.content?.caption || '').trim();

  if (!teks) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan teks untuk diubah menjadi VN.\nContoh: *${prefix}${command} Halo selamat malam*` },
      { quoted: message }
    );
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
  const rawAudio = await getVoiceBuffer(teks.slice(0, 500));
  if (!rawAudio) {
    return await sock.sendMessage(
      remoteJid,
      { text: '❌ Gagal menghasilkan audio suara.' },
      { quoted: message }
    );
  }

  const audio = await toOpus(rawAudio);
  await sock.sendMessage(
    remoteJid,
    { audio, mimetype: 'audio/ogg; codecs=opus', ptt: true },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ['vn'],
  OnlyPremium: false,
  OnlyOwner: false,
};
