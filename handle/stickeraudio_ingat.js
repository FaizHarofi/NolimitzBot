import { ingatVisualDibalasVN, ingatStikerSuaraMasuk } from '../lib/stickerAudioCache.js';

async function process(sock, messageInfo) {
  try {

    if (messageInfo?.type === 'audio' || messageInfo?.type === 'document') {
      ingatVisualDibalasVN(messageInfo.remoteJid, messageInfo.message);
    } else if (messageInfo?.type === 'sticker') {

      ingatStikerSuaraMasuk(messageInfo.remoteJid, messageInfo.message);
    }
  } catch {

  }
  return true;
}

export default {
  name: 'StickerAudio Ingat',

  priority: 0,
  process,
};
