import config from '../config.js';
import { getAnonPartner } from '../lib/anonymousStore.js';

function isCommandText(text) {
  const prefixes = Array.isArray(config.prefix) ? config.prefix : ['.'];
  return prefixes.some((p) => text.startsWith(p));
}

async function process(sock, messageInfo) {
  const { isGroup, remoteJid, fullText, isBot } = messageInfo;
  if (isGroup || isBot) return true;

  const partner = getAnonPartner(remoteJid);
  if (!partner) return true;

  const text = String(fullText || '').trim();
  if (!text || isCommandText(text)) return true;

  try {
    await sock.sendMessage(partner, { text });
  } catch {}

  return false;
}

export const name = 'Anonymous Chat Relay';

export default {
  name,
  priority: 13,
  process,
};
