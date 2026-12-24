import { jidNormalizedUser } from 'baileys';
import { getSetting } from '../lib/database.js';

const cooldown = new Map();

async function process(sock, messageInfo) {
  const { isGroup, remoteJid, mentionedJid, message, isBot, prefix } = messageInfo;
  if (!isGroup || isBot || prefix) return true;
  if (getSetting('mention_reply_on', 'off') !== 'on') return true;
  if (!Array.isArray(mentionedJid) || !mentionedJid.length) return true;

  const botJid = sock.user?.id ? jidNormalizedUser(sock.user.id) : '';
  const botLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : '';
  const isBotMentioned = mentionedJid.some((j) => {
    const norm = jidNormalizedUser(j);
    return (botJid && norm === botJid) || (botLid && norm === botLid);
  });

  if (!isBotMentioned) return true;

  const now = Date.now();
  if (now - (cooldown.get(remoteJid) || 0) < 15000) return true;
  cooldown.set(remoteJid, now);

  const text = getSetting(
    'mention_reply_text',
    'Halo! Ada yang bisa saya bantu? Ketik *.menu* untuk melihat daftar fitur.'
  );
  await sock.sendMessage(remoteJid, { text }, { quoted: message }).catch(() => {});
  return true;
}

export const name = 'Mention Auto-Reply';

export default {
  name,
  priority: 14,
  process,
};
