import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('autoviewonce', 'off');
    return await reply(
      m,
      `👁️ *Auto Buka View Once*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('autoviewonce', arg);
  await reply(m, `✅ *Auto View Once* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autoviewonce', 'autovo'],
  OnlyPremium: false,
  OnlyOwner: true,
};
