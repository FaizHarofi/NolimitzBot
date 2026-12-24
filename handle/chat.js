import { incrementUserChatCount } from '../lib/totalchat.js';
import { markUserActive } from '../lib/users.js';
import { addChat } from '../lib/chatManager.js';
import { downloadMedia } from '../lib/utils.js';
import { findGroup } from '../lib/group.js';

async function process(sock, messageInfo) {
  const { remoteJid, message, id, sender, senderLid, isGroup, fullText, type } = messageInfo;

  try {
    if (isGroup) {
      await incrementUserChatCount(remoteJid, sender);

      markUserActive(senderLid || sender);

      let newMessage;

      if (type === 'sticker' && (await findGroup(remoteJid))?.fitur?.antidelete) {
        const mediaPath = `./tmp/${await downloadMedia(message)}`;
        newMessage = {
          id,
          text: mediaPath,
          type,
        };
      } else if (fullText) {

        newMessage = {
          id,
          text: fullText,
        };
      }

      if (newMessage) {
        addChat(sender, newMessage);
      }
    }
  } catch (error) {

    console.error('Error dalam proses Chat:', error?.message || error);
  }

  return true;
}

export default {
  name: 'Chat',
  priority: 3,
  process,
};
