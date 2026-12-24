import { cekSilent } from '../lib/silent.js';
import { isOwner } from '../lib/users.js';
import { logTracking } from '../lib/utils.js';

async function process(sock, messageInfo) {
  const { remoteJid, isGroup, sender, senderLid, id } = messageInfo;
  if (!isGroup) return true;

  try {

    if (isOwner(senderLid)) return true;

    const data = cekSilent(remoteJid, senderLid, sender);
    if (!data) return true;

    logTracking(`Silent Handler - hapus & abaikan pesan ${data.user_id} di ${remoteJid}`);

    await sock
      .sendMessage(remoteJid, {
        delete: { remoteJid, id, participant: senderLid, fromMe: false },
      })
      .catch((error) => {

        console.warn(`[SILENT] Gagal menghapus pesan di ${remoteJid}: ${error?.message || error}`);
      });

    return false;
  } catch (error) {
    console.error('Error dalam proses Silent:', error?.message || error);
    return true;
  }
}

export default {
  name: 'Silent',
  priority: 1,
  process,
};
