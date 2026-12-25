import { reply } from '../../lib/utils.js';
import { findGroup } from '../../lib/group.js';
import { handleActiveFeatures } from '../../lib/participant_update.js';
import mess from '../../strings.js';

async function handle(sock, messageInfo) {
  const { m, remoteJid, isGroup, content, prefix, command, senderLid, mentionedJid } = messageInfo;
  if (!isGroup) {
    return await reply(m, mess.general.isGroup);
  }

  const event = (content || '').trim().toLowerCase();
  const actionMap = {
    welcome: 'add',
    add: 'add',
    left: 'remove',
    bye: 'remove',
    remove: 'remove',
    promote: 'promote',
    demote: 'demote',
  };

  const action = actionMap[event];
  if (!action) {
    return await reply(
      m,
      `_⚠️ Format:_ *${prefix}${command} welcome | left | promote | demote*`
    );
  }

  const target = (Array.isArray(mentionedJid) && mentionedJid[0]) || senderLid;
  const groupData = await findGroup(remoteJid);
  if (!groupData) {
    return await reply(m, '⚠️ Data grup belum terdaftar di database.');
  }

  await handleActiveFeatures(
    sock,
    {
      id: remoteJid,
      action,
      participants: [target],
    },
    groupData.fitur
  );
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['simulate'],
  OnlyPremium: false,
  OnlyOwner: true,
};
