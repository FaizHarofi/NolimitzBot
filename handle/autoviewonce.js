import { downloadContentFromMessage } from 'baileys';
import { getSetting } from '../lib/database.js';

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function process(sock, messageInfo) {
  const { remoteJid, message, isBot } = messageInfo;
  if (isBot) return true;
  if (getSetting('autoviewonce', 'off') !== 'on') return true;

  const msg = message?.message;
  if (!msg) return true;

  const vo =
    msg.viewOnceMessage?.message ||
    msg.viewOnceMessageV2?.message ||
    msg.viewOnceMessageV2Extension?.message ||
    (msg.imageMessage?.viewOnce ? { imageMessage: msg.imageMessage } : null) ||
    (msg.videoMessage?.viewOnce ? { videoMessage: msg.videoMessage } : null) ||
    (msg.audioMessage?.viewOnce ? { audioMessage: msg.audioMessage } : null);

  if (!vo) return true;

  try {
    if (vo.imageMessage) {
      const stream = await downloadContentFromMessage(vo.imageMessage, 'image');
      const buf = await streamToBuffer(stream);
      await sock.sendMessage(
        remoteJid,
        { image: buf, caption: vo.imageMessage.caption || '👁️ _Auto View Once_' },
        { quoted: message }
      );
    } else if (vo.videoMessage) {
      const stream = await downloadContentFromMessage(vo.videoMessage, 'video');
      const buf = await streamToBuffer(stream);
      await sock.sendMessage(
        remoteJid,
        { video: buf, caption: vo.videoMessage.caption || '👁️ _Auto View Once_' },
        { quoted: message }
      );
    } else if (vo.audioMessage) {
      const stream = await downloadContentFromMessage(vo.audioMessage, 'audio');
      const buf = await streamToBuffer(stream);
      await sock.sendMessage(
        remoteJid,
        { audio: buf, mimetype: 'audio/mp4', ptt: Boolean(vo.audioMessage.ptt) },
        { quoted: message }
      );
    }
  } catch {}

  return true;
}

export const name = 'Auto View Once';

export default {
  name,
  priority: 16,
  process,
};
