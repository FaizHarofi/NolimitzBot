import { removeUser, getUser, isUserPlaying } from '../../database/temporary_db/tebakbendera.js';
import { addUser, updateUser, deleteUser, findUser } from '../../lib/users.js';
import mess from '../../strings.js';

function rapikanJawaban(teks) {
  return String(teks || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

async function process(sock, messageInfo) {
  const { remoteJid, content, fullText, message, sender, senderLid } = messageInfo;

  if (isUserPlaying(remoteJid)) {
    const data = getUser(remoteJid);
    if (!data) return true;

    const jawabanPemain = rapikanJawaban(fullText);

    if (jawabanPemain.includes('nyerah')) {
      removeUser(remoteJid);
      if (data && data.timer) {
        clearTimeout(data.timer);
      }

      if (mess.game_handler.menyerah) {
        const messageWarning = mess.game_handler.menyerah
          .replace('@answer', data.answer)
          .replace('@command', data.command);

        await sock.sendMessage(
          remoteJid,
          {
            text: messageWarning,
          },
          { quoted: message },
        );
      }
      return false;
    }

    if (jawabanPemain === rapikanJawaban(data.answer)) {
      if (data && data.timer) {
        clearTimeout(data.timer);
      }

      const hadiah = data.hadiah;

      const user = await findUser(senderLid, 'tebak bendera game');

      if (user) {
        const [docId, userData] = user;
        const moneyAdd = (userData.money || 0) + hadiah;
        await updateUser(senderLid, { money: moneyAdd });
      } else {
      }

      removeUser(remoteJid);
      if (mess.game_handler.tebak_bendera) {
        const messageNotif = mess.game_handler.tebak_bendera.replace('@hadiah', hadiah);
        await sock.sendMessage(
          remoteJid,
          {
            text: messageNotif,
          },
          { quoted: message },
        );
      }
      return false;
    }
  }

  return true;
}

export const name = 'Tebak Bendera';
export const priority = 10;
export { process };
