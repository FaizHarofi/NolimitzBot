import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('areact', 'off');
    return await reply(
      m,
      `⚡ *Auto React Command*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('areact', arg);
  await reply(m, `✅ *Auto React* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['areact', 'autoreact'],
  OnlyPremium: false,
  OnlyOwner: true,
};
