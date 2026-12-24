import config from '../config.js';
import { getMenfessSession } from '../lib/menfessStore.js';

function isCommandText(text) {
  const prefixes = Array.isArray(config.prefix) ? config.prefix : ['.'];
  return prefixes.some((p) => text.startsWith(p));
}

async function process(sock, messageInfo) {
  const { isGroup, remoteJid, fullText, message, isBot } = messageInfo;
  if (isGroup || isBot) return true;

  const session = getMenfessSession(remoteJid);
  if (!session?.partnerJid) return true;

  const text = String(fullText || '').trim();
  if (!text || isCommandText(text)) return true;

  try {
    await sock.sendMessage(session.partnerJid, {
      text: `💬 *Anonim:* ${text}`,
    });
  } catch {}

  return false;
}

export const name = 'Menfess Relay';

export default {
  name,
  priority: 12,
  process,
};
