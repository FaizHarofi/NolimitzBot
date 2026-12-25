import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('autojoingc', 'off');
    return await reply(
      m,
      `🔗 *Auto Join Grup (via Link)*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('autojoingc', arg);
  await reply(m, `✅ *Auto Join Grup* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autojoingc'],
  OnlyPremium: false,
  OnlyOwner: true,
};
