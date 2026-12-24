import { reply } from '../../lib/utils.js';
import { getSetting, setSetting } from '../../lib/database.js';
import config from '../../config.js';

const VALID_TYPES = ['v1', 'v2', 'v3'];

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  const arg = (content || '').trim().toLowerCase();

  if (config.mode === 'development') {
    console.log(
      `[SETMENU_DEBUG] arg="${arg}" | current="${getSetting('typemenu', config.typemenu || 'v1')}" | to=${remoteJid}`
    );
  }

  if (!VALID_TYPES.includes(arg)) {
    const rawCurrent = getSetting('typemenu', config.typemenu || 'v1');
    const current = VALID_TYPES.includes(rawCurrent) ? rawCurrent : 'v1';
    return await sock.sendMessage(
      remoteJid,
      {
        text: `_⚠️ Format:_ *${prefix}${command} <tipe>*\n_Pilihan:_ *v1 | v2 | v3*\n_Aktif saat ini:_ *${current}*`,
      },
      { quoted: message }
    );
  }

  setSetting('typemenu', arg);
  await reply(m, `✅ *Type Menu* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['setmenu'],
  OnlyPremium: false,
  OnlyOwner: true,
};
