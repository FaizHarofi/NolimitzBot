import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim().toLowerCase();

  if (!['on', 'off', 'react'].includes(arg)) {
    const current = getSetting('autostatus', 'off');
    return await reply(
      m,
      `👁️ *Auto View Status/Story*\n\n` +
        `Format: *${prefix}${command} on | react | off*\n` +
        `• *on* — otomatis lihat status\n` +
        `• *react* — lihat status + kirim reaksi 💚\n` +
        `• *off* — matikan\n\n` +
        `Status saat ini: *${current}*`
    );
  }

  setSetting('autostatus', arg);
  await reply(m, `✅ *Auto Status* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autostatus'],
  OnlyPremium: false,
  OnlyOwner: true,
};
