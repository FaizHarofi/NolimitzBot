import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('autotyping', 'off');
    return await reply(
      m,
      `⌨️ *Auto Typing*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('autotyping', arg);
  await reply(m, `✅ *Auto Typing* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autotyping'],
  OnlyPremium: false,
  OnlyOwner: true,
};
