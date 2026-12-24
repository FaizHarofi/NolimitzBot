import { reply } from '../../lib/utils.js';
import { getSetting, setSetting } from '../../lib/database.js';
import config from '../../config.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = (content || '').trim().toLowerCase();

  if (arg !== 'on' && arg !== 'off') {
    const cur = getSetting('autoread', config.autoread ? 'on' : 'off');
    return await reply(
      m,
      `_⚠️ Format:_ *${prefix}${command} on/off*\n_Status saat ini:_ *${cur}*`
    );
  }

  setSetting('autoread', arg);
  await reply(m, `✅ *Autoread* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autoread'],
  OnlyPremium: false,
  OnlyOwner: true,
};
