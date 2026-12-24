import { getSetting, setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  const raw = String(content || '').trim();

  if (command === 'setmention') {
    if (!raw) {
      const curr = getSetting('mention_reply_text', 'Ada yang bisa saya bantu? Ketik .menu untuk melihat daftar fitur.');
      return await reply(
        m,
        `💬 *Set Auto-Reply Mention*\nFormat: *${prefix}${command} <teks>*\nTeks saat ini:\n_${curr}_`
      );
    }
    setSetting('mention_reply_text', raw);
    setSetting('mention_reply_on', 'on');
    return await reply(m, `✅ Teks balasan saat bot di-mention disimpan dan diaktifkan.`);
  }

  const arg = raw.toLowerCase();
  if (!['on', 'off'].includes(arg)) {
    const current = getSetting('mention_reply_on', 'off');
    return await reply(
      m,
      `🔔 *Auto-Reply Mention*\nFormat: *${prefix}${command} on | off*\nStatus saat ini: *${current}*`
    );
  }

  setSetting('mention_reply_on', arg);
  await reply(m, `✅ *Auto-Reply Mention* berhasil diubah menjadi *${arg}*.`);
}

export default {
  handle,
  Commands: ['mention', 'setmention'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: true,
};
