import { setSetting } from '../../lib/database.js';
import { reply } from '../../lib/utils.js';

const MODE_MAP = {
  gconly: {
    value: 'group',
    desc: 'Bot sekarang hanya merespons di *Grup* saja (selain owner).',
  },
  privateonly: {
    value: 'private',
    desc: 'Bot sekarang hanya merespons di *Chat Pribadi* saja (selain owner).',
  },
  allchat: {
    value: 'both',
    desc: 'Bot sekarang merespons di *Grup & Chat Pribadi*.',
  },
};

async function handle(sock, messageInfo) {
  const { m, command } = messageInfo;
  const target = MODE_MAP[command];
  if (!target) return;

  setSetting('bot_destination', target.value);
  await reply(m, `✅ ${target.desc}`);
}

export default {
  handle,
  Commands: Object.keys(MODE_MAP),
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: true,
};
