import { reply } from '../../lib/utils.js';
import { getSetting, setSetting } from '../../lib/database.js';
import config from '../../config.js';

const VALID_TYPES = ['v1', 'v2', 'v3'];

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = (content || '').trim().toLowerCase();

  if (!VALID_TYPES.includes(arg)) {
    const current = getSetting('typereply', config.typereply || 'v1');
    return await reply(
      m,
      `_⚠️ Format:_ *${prefix}${command} <tipe>*\n_Pilihan:_ *v1 | v2 | v3*\n_Aktif saat ini:_ *${current}*`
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
