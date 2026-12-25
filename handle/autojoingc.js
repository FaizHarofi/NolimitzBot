import { getSetting } from '../lib/database.js';

const joinedCodes = new Set();

async function process(sock, messageInfo) {
  const { fullText, isBot, prefix } = messageInfo;
  if (isBot || prefix) return true;
  if (getSetting('autojoingc', 'off') !== 'on') return true;

  const match = String(fullText || '').match(/https?:\/\/chat\.whatsapp\.com\/([0-9A-Za-z]{20,24})/i);
  if (!match) return true;

  const code = match[1];
  if (joinedCodes.has(code)) return true;
  joinedCodes.add(code);

  try {
    await sock.groupAcceptInvite(code);
  } catch {}

  return true;
}

export const name = 'Auto Join Group';

export default {
  name,
  priority: 17,
  process,
};
