import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('autodl', 'off');
    return await reply(
      m,
      `⚙️ *Auto Downloader*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('autodl', arg);
  await reply(m, `✅ *Auto Downloader* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autodl'],
  OnlyPremium: false,
  OnlyOwner: true,
};
