import { registerUser, findUser, updateUser, isOwner } from '../lib/users.js';
import { SLRcheckMessage } from '../lib/slr.js';
import { findGroup, addGroup, isUserBlocked, isFiturBlocked, DEFAULT_FITUR } from '../lib/group.js';
import { logWithTime, warning, logTracking } from '../lib/utils.js';
import mess from '../strings.js';
import { getGroupMetadata, pesertaAdalahAdmin } from '../lib/cache.js';
import { createBoundedSet } from '../lib/boundedStore.js';
import { logHandlerError } from '../lib/errorLogger.js';

const notifiedUsers = createBoundedSet({ max: 5000, ttl: 6 * 60 * 60 * 1000 });

async function process(sock, messageInfo) {
  const { remoteJid, sender, senderLid, isGroup, pushName, command, message, mentionedJid } =
    messageInfo;

  if (!senderLid) return true;

  try {
    const selfChecker = await findGroup('owner');
    if (selfChecker && command != 'public') {
      console.log('BOT SEDANG SELF, Ketik .public untuk mengaktifkan bot kembali');
      logWithTime('System', `BOT SEDANG DI SELF`);
      if (isOwner(senderLid)) {
        return true;
      }
      return false;
    }

    const user = await findUser(senderLid, 'Debug 5');

    if (isGroup) {

      const dataGrub = await findGroup(remoteJid);
      if (!dataGrub) {

        await addGroup(remoteJid, {
          fitur: { ...DEFAULT_FITUR },
          userBlock: [],
        });
      }

      const isBaned = await isUserBlocked(remoteJid, senderLid);

      if (isBaned) {
        const notifKey = `ban-${remoteJid}-${senderLid}`;
        if (!notifiedUsers.has(notifKey)) {
          notifiedUsers.add(notifKey);
          logTracking(`User Handler - ban-${remoteJid}-${senderLid}`);
          await sock.sendMessage(remoteJid, { text: mess.general.isBaned }, { quoted: message });
        }

        warning(pushName, `User sedang di ban di grub ini`);
        return false;
      }

      const isBlockFitur = await isFiturBlocked(remoteJid, command);
      if (isBlockFitur) {
        const notifKey = `fiturblocked-${remoteJid}-${command}`;
        if (!notifiedUsers.has(notifKey)) {
          notifiedUsers.add(notifKey);
          logTracking(`User Handler - fiturblocked-${remoteJid}-${command}`);
          await sock.sendMessage(
            remoteJid,
            { text: mess.general.fiturBlocked },
            { quoted: message },
          );
        }

        warning(pushName, `Fitur sedang di ban di grub ini`);
        return false;
      }

      if (mentionedJid?.length > 0) {
        const isSlr = await SLRcheckMessage(remoteJid);
        if (isSlr) {
          const groupMetadata = await getGroupMetadata(sock, remoteJid);

          const participants = groupMetadata?.participants || [];

          const isAdmin = pesertaAdalahAdmin(participants, mentionedJid[0]);
          if (isAdmin) {
            logTracking(`User Handler - SLR Fitur on`);
            await sock.sendMessage(remoteJid, { text: isSlr }, { quoted: message });
            return;
          }
        }
      }
    }
    if (user) {
      const [docId, userData] = user;

      const status = userData.status;
      if (status === 'block') {

        const notifKey = `block-${senderLid}`;
        if (!notifiedUsers.has(notifKey)) {
          notifiedUsers.add(notifKey);
          logTracking(`User Handler - block-${senderLid}`);
          await sock.sendMessage(remoteJid, { text: mess.general.isBlocked }, { quoted: message });
        }

        warning(pushName, `User sedang di block`);
        return false;
      }

      let { level, level_cache } = userData;

      level_cache += 1;

      if (level_cache > 100) {
        level += 1;
        level_cache = 0;
      }

      await updateUser(senderLid, { level, level_cache });
    } else {
      try {

        const username = `user_${senderLid.toLowerCase()}`;
        const res = registerUser(senderLid, username);
      } catch (error) {
        console.log('GAGAL REGISTER OTOMATIS :', error);
      }
    }

    return true;
  } catch (error) {

    logWithTime('System', `Error dalam proses register: ${error?.message || error}`);
    logHandlerError(error, {
      plugin: 'handle/usersHandle.js',
      command: messageInfo?.command,
      sender: messageInfo?.sender,
      remoteJid: messageInfo?.remoteJid,
    });
    return false;
  }
}

export default {
  name: 'Users & Grub Handle',
  priority: 3,
  process,
};
