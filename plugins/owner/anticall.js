import config from '../../config.js';
import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('anticall', config.anticall ? 'on' : 'off');
    return await reply(
      m,
      `📵 *Anti-Call*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('anticall', arg);
  await reply(m, `✅ *Anti-Call* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['anticall'],
  OnlyPremium: false,
  OnlyOwner: true,
};
