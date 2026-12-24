import { reply } from '../../lib/utils.js';
import { getSetting, setSetting } from '../../lib/database.js';
import config from '../../config.js';

const VALID_TYPES = ['v1', 'v2'];

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  const arg = (content || '').trim().toLowerCase();

  if (config.mode === 'development') {
    console.log(
      `[SETREPLY_DEBUG] arg="${arg}" | current="${getSetting('typereply', config.typereply || 'v1')}" | to=${remoteJid}`
    );
  }

  if (!VALID_TYPES.includes(arg)) {
    const rawCurrent = getSetting('typereply', config.typereply || 'v1');
    const current = rawCurrent === 'v3' ? 'v2' : VALID_TYPES.includes(rawCurrent) ? rawCurrent : 'v1';
    return await sock.sendMessage(
      remoteJid,
      {
        text: `_⚠️ Format:_ *${prefix}${command} <tipe>*\n_Pilihan:_ *v1 | v2*\n_Aktif saat ini:_ *${current}*`,
      },
      { quoted: message }
    );
  }

  setSetting('typereply', arg);
  await reply(m, `✅ *Type Reply* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['setreply'],
  OnlyPremium: false,
  OnlyOwner: true,
};
