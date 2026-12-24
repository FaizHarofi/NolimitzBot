import { reply } from '../../lib/utils.js';
import { getSetting, setSetting } from '../../lib/database.js';
import config from '../../config.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const arg = (content || '').trim().toLowerCase();

  if (arg !== 'on' && arg !== 'off') {
    const cur = getSetting('autobio', 'off');
    return await reply(
      m,
      `_⚠️ Format:_ *${prefix}${command} on/off*\n_Status saat ini:_ *${cur}*`
    );
  }

  setSetting('autobio', arg);
  if (arg === 'on' && typeof sock.updateProfileStatus === 'function') {
    const uptimeSec = Math.floor(process.uptime());
    const h = Math.floor(uptimeSec / 3600);
    const min = Math.floor((uptimeSec % 3600) / 60);
    try {
      const botName = getSetting('bot_name', config.bot_name || config.owner_name || 'Nolimitz');
      await sock.updateProfileStatus(`${botName} v${global.version || '5.5.2'} | Active ${h}j ${min}m`);
    } catch {}
  }

  await reply(m, `✅ *Autobio* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['autobio'],
  OnlyPremium: false,
  OnlyOwner: true,
};
