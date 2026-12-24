import { getGroupMetadata } from '../lib/cache.js';
import { getSetting } from '../lib/database.js';
import { isOwner } from '../lib/users.js';

async function process(sock, messageInfo) {
  const { isGroup, remoteJid, mentionedJid, sender, senderLid, message, isBot } = messageInfo;
  if (!isGroup || isBot) return true;
  if (getSetting(`antitag:${remoteJid}`, 'off') !== 'on') return true;
  if (!Array.isArray(mentionedJid) || mentionedJid.length < 5) return true;

  if (isOwner(senderLid) || isOwner(sender)) return true;

  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  const isAdmin = groupMetadata?.participants?.some(
    (p) => (p.phoneNumber === sender || p.id === senderLid) && p.admin
  );
  if (isAdmin) return true;

  try {
    await sock.sendMessage(remoteJid, { delete: message.key });
    await sock.sendMessage(remoteJid, {
      text: `⚠️ @${(sender || '').split('@')[0]} dilarang melakukan spam tag massal di grup ini!`,
      mentions: sender ? [sender] : [],
    });
    return false;
  } catch {}

  return true;
}

export const name = 'Anti Tag Massal';

export default {
  name,
  priority: 11,
  process,
};
