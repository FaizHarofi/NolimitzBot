// handle/menu.js

import menuProxy, { loadMenuOnce, getMenuBadges } from '../database/menu.js';
import config from '../config.js';
import { getSetting } from '../lib/database.js';

import { readFileAsBuffer } from '../lib/fileHelper.js';

import { reply, style, getCurrentDate, readMore } from '../lib/utils.js';

import { isOwner, isPremiumUser } from '../lib/users.js';

import { prepareWAMessageMedia, generateWAMessageFromContent, jidNormalizedUser } from 'baileys';

/* =========================
   CONFIG
========================= */

const GROUP_LINK = 'https://www.whatsapp.com/channel/0029VaDSRuf05MUekJbazP1D';

const MENU_MEDIA_FILE = '@assets/allmenu.jpg';

/* =========================
   USER ROLE
========================= */

function getUserRole(sender) {
  if (isOwner(sender)) {
    return 'Owner';
  }

  if (isPremiumUser(sender)) {
    return 'Premium';
  }

  return 'User';
}

/* =========================
   MENU FORMAT
========================= */

function formatMenu(title, items) {
  const badges = getMenuBadges();
  const formattedItems = items.map((item) => {
    if (typeof item === 'string') {
      const badge = badges[item] || '';
      return `┣⌬ ${item}${badge}`;
    }

    if (typeof item === 'object' && item.command && item.description) {
      const badge = badges[item.command] || '';
      return `┣⌬ ${item.command}${badge} ${item.description}`;
    }

    return '┣⌬ [Invalid item]';
  });

  return `┏━『 *${title.toUpperCase()}* 』
┃
${formattedItems.join('\n')}
┗━━━━━━━◧`;
}

function buildMainMenu(menuData) {
  return `
┏━『 *MENU UTAMA* 』
┃
${Object.keys(menuData)
  .map((key) => `┣⌬ ${key}`)
  .join('\n')}
┗━━━━━━━◧

_Ketik nama kategori untuk melihat isinya._
_Contoh: *.menu ai* atau *.allmenu* untuk menampilkan semua menu_`;
}

function buildAllMenu(pushName, roleUser, date, menuData) {
  return `
╭─────────────
│ ᴺᵃᵐᵉ  : *${pushName || 'Unknown'}*
│ ˢᵗᵃᵗᵘˢ : *${roleUser}*
│ ᴰᵃᵗᵉ   : *${date}*
├────
╰──────────────

${readMore()}

${Object.keys(menuData)
  .map((key) => formatMenu(key, menuData[key]))
  .join('\n\n')}`;
}

/* =========================
   SEND INTERACTIVE MENU
========================= */

async function sendInteractiveMenu(sock, jid, quoted, pushName, text, imageBuffer) {
  try {
    const { imageMessage } = await prepareWAMessageMedia(
      { image: imageBuffer },
      { upload: sock.waUploadToServer },
    );

    const content = {
      viewOnceMessage: {
        message: {
          interactiveMessage: {
            body: {
              text,
            },

            footer: {
              text: `${getSetting('bot_name', config.bot_name || config.owner_name || 'Nolimitz')} ${global.version}`,
            },

            header: {
              title: `Halo ${pushName}`,
              hasMediaAttachment: true,
              imageMessage,
            },

            nativeFlowMessage: {
              buttons: [
                {
                  name: 'cta_url',
                  buttonParamsJson: JSON.stringify({
                    display_text: 'Join Channel',
                    url: GROUP_LINK,
                  }),
                },
              ],
            },
          },
        },
      },
    };

    const msg = generateWAMessageFromContent(jid, content, {
      quoted,
      userJid: sock.user?.id ? jidNormalizedUser(sock.user.id) : undefined,
    });
    await sock.relayMessage(jid, msg.message, { messageId: msg.key.id });
    return msg;
  } catch (err) {
    console.error('Interactive Menu Error:', err);

    // fallback normal image
    return await sock.sendMessage(
      jid,
      {
        image: imageBuffer,
        caption: text,
      },
      {
        quoted,
      },
    );
  }
}

/* =========================
   MAIN HANDLER
========================= */

async function sendMenuMediaOrText(sock, jid, text, quoted) {
  try {
    const buffer = await readFileAsBuffer(MENU_MEDIA_FILE);
    const msg = { caption: text };
    const lowerFile = MENU_MEDIA_FILE.toLowerCase();
    if (lowerFile.endsWith('.mp4')) {
      msg.video = buffer;
    } else if (lowerFile.endsWith('.gif')) {
      msg.video = buffer;
      msg.gifPlayback = true;
    } else {
      msg.image = buffer;
    }
    return await sock.sendMessage(jid, msg, { quoted });
  } catch (err) {
    console.error('Menu v2 media error:', err?.message || err);
    return await sock.sendMessage(jid, { text }, { quoted });
  }
}

async function handle(sock, messageInfo) {
  const { m, remoteJid, pushName, sender, senderLid, content, command, message } = messageInfo;

  const roleUser = getUserRole(senderLid);

  const date = getCurrentDate();

  const category = (content || '').toLowerCase();

  const menuData = await loadMenuOnce();
  const rawTypeMenu = getSetting('typemenu', config.typemenu || 'v1');
  const typeMenu = ['v1', 'v2', 'v3'].includes(rawTypeMenu) ? rawTypeMenu : 'v1';

  let result;

  /* =========================
     CATEGORY MENU
  ========================= */

  if (category && menuData[category]) {
    const response = formatMenu(category, menuData[category]);

    result = await reply(m, style(response));
  } else if (command === 'menu') {
    /* =========================
     MENU UTAMA
  ========================= */
    const response = buildMainMenu(menuData);

    if (typeMenu === 'v3') {
      const buffer = await readFileAsBuffer(MENU_MEDIA_FILE);
      result = await sendInteractiveMenu(sock, remoteJid, message, pushName, style(response), buffer);
    } else if (typeMenu === 'v2') {
      result = await sendMenuMediaOrText(sock, remoteJid, style(response), message);
    } else {
      // v1: teks polosan
      result = await sock.sendMessage(remoteJid, { text: style(response) }, { quoted: message });
    }
  } else if (command === 'allmenu') {
    const response = buildAllMenu(pushName, roleUser, date, menuData);
    const caption = `
${style(response)}

──────────────────
📢 SALURAN:
${GROUP_LINK}
`;

    if (typeMenu === 'v1') {
      // v1: teks polosan
      result = await sock.sendMessage(remoteJid, { text: caption.trim() }, { quoted: message });
    } else if (typeMenu === 'v3') {
      const buffer = await readFileAsBuffer(MENU_MEDIA_FILE);
      result = await sendInteractiveMenu(sock, remoteJid, message, pushName, caption.trim(), buffer);
    } else {
      result = await sendMenuMediaOrText(sock, remoteJid, caption.trim(), message);
    }
  }
}

/* =========================
   EXPORT
========================= */

export default {
  Commands: ['menu', 'allmenu'],

  OnlyPremium: false,

  OnlyOwner: false,

  handle,
};
