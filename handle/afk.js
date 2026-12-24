import { resolveUser, claimAfkReturn } from '../lib/users.js';
import { formatDuration, logTracking, sendMessageWithMention, convertToJid } from '../lib/utils.js';
import { logCustom } from '../lib/logger.js';
import mess from '../strings.js';

async function process(sock, messageInfo) {
  const { remoteJid, message, sender, senderLid, pushName, mentionedJid, isGroup } = messageInfo;

  try {

    const buildAfkMessage = (name, afkData) => {
      if (!mess.handler?.afk) return null;
      const durasiAfk = formatDuration(afkData.lastChat || afkData.lastchat || 0);
      const alasanTeks = afkData.alasan ? `\n\n📌 ${afkData.alasan}` : '\n\n📌 Tanpa Alasan';

      const quotedSender = `@${name.split('@')[0]}`;

      return mess.handler.afk
        .replace('@sender', quotedSender)
        .replace('@durasi', durasiAfk)
        .replace('@alasan', alasanTeks);
    };

    if (isGroup && Array.isArray(mentionedJid) && mentionedJid.length > 0) {
      for (const jid of mentionedJid) {

        const mentionedUser = resolveUser(jid);
        if (!Array.isArray(mentionedUser)) continue;

        const [, userData] = mentionedUser;
        if (userData?.status === 'afk' && userData.afk) {
          const numberJid = await convertToJid(sock, jid);

          const afkMessage = buildAfkMessage(numberJid || 'Pengguna', userData.afk);
          if (afkMessage) {
            logTracking(`Afk Handler (tag) - ${jid}`);

            await sendMessageWithMention(sock, remoteJid, afkMessage, message, numberJid);
          }
          break;
        }
      }
    }

    const dataAfk = claimAfkReturn(senderLid);

    if (dataAfk) {
      if (mess.handler?.afk_message) {
        const afkMessage = mess.handler.afk_message
          .replace('@sender', pushName)
          .replace('@durasi', formatDuration(dataAfk.lastChat || dataAfk.lastchat || 0))
          .replace('@alasan', dataAfk.alasan ? `\n\n📌 ${dataAfk.alasan}` : '\n\n📌 Tanpa Alasan');

        if (afkMessage) {
          logTracking(`Afk Handler (kembali) - ${sender}`);
          await sock.sendMessage(remoteJid, { text: afkMessage }, { quoted: message });
        }
      }

      return false;
    }
  } catch (error) {
    logCustom('error', error, `ERROR-AFK-HANDLE.txt`);
  }

  return true;
}

export default {
  name: 'Afk',
  priority: 3,
  process,
};
