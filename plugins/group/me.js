import { findUser, isOwner, isPremiumUser } from '../../lib/users.js';
import { getGroupMetadata } from '../../lib/cache.js';
import { getRpgProfile } from '../../lib/rpg.js';

async function handle(sock, messageInfo) {
  try {
    const { remoteJid, isGroup, message, sender, senderLid, pushName } = messageInfo;
    const dataUsers = await findUser(senderLid, 'me');
    const userData = dataUsers?.[1] || {};

    let roleInGroup = '-';
    if (isGroup) {
      const groupMetadata = await getGroupMetadata(sock, remoteJid);
      const participants = groupMetadata?.participants || [];
      const isAdmin = participants.some(
        (p) => (p.phoneNumber === sender || p.id === senderLid) && p.admin
      );
      roleInGroup = isAdmin ? 'Admin' : 'Member';
    }

    const role =
      isOwner(senderLid) || isOwner(sender)
        ? 'Owner'
        : isPremiumUser(senderLid) || isPremiumUser(sender)
          ? 'Premium'
          : userData.role || 'User';

    const displayNum = (sender || senderLid || '-').split('@')[0];
    const rpg = getRpgProfile(senderLid);

    const lines = [
      `╭––「 *PROFIL USER* 」`,
      `┆ダ Nama    : *${userData.username || pushName || 'User'}*`,
      `┆ダ Nomor   : ${displayNum}`,
      `┆ダ Status  : *${role}*`,
    ];

    if (isGroup) {
      lines.push(`┆ダ Grup    : ${roleInGroup}`);
    }

    lines.push(
      `┆ダ Level   : ${userData.level || 1}`,
      `┆ダ Money   : ${(userData.money || 0).toLocaleString('id-ID')}`,
      `┆ダ Badge   : ${userData.achievement || 'gamers'}`
    );

    if (rpg) {
      lines.push(
        `╰──────────────༓`,
        ``,
        `╭––「 *STATISTIK RPG* 」`,
        `┆ダ Nama    : ${rpg.name}`,
        `┆ダ Level   : ${rpg.level} (EXP ${rpg.exp}/${rpg.level * 100})`,
        `┆ダ HP      : ${rpg.hp}/${rpg.max_hp}`,
        `┆ダ Rumah   : ${rpg.house}`
      );
    }

    lines.push(`╰──────────────༓`);

    await sock.sendMessage(remoteJid, { text: lines.join('\n') }, { quoted: message });
  } catch (error) {
    console.error('Error in me plugin:', error.message);
  }
}

export default {
  handle,
  Commands: ['me', 'profile'],
  OnlyPremium: false,
  OnlyOwner: false,
};
