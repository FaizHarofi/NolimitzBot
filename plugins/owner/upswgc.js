import crypto from 'node:crypto';
import { prepareWAMessageMedia, generateWAMessageFromContent } from 'baileys';
import fs from 'fs';
import path from 'path';

import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';

async function buildInnerContent(conn, content) {
  if (content.text && !content.image && !content.video) {
    return { extendedTextMessage: { text: content.text } };
  }

  if (content.image) {
    const { imageMessage } = await prepareWAMessageMedia(
      { image: content.image, caption: content.caption || '' },
      { upload: conn.waUploadToServer },
    );
    return { imageMessage };
  }

  if (content.video) {
    const { videoMessage } = await prepareWAMessageMedia(
      { video: content.video, caption: content.caption || '' },
      { upload: conn.waUploadToServer },
    );
    return { videoMessage };
  }

  throw new Error('Tipe media tidak didukung untuk status grup');
}

/**
 * SEND GROUP STATUS
 */
async function groupStatus(conn, jid, content) {
  const { backgroundColor } = content;
  delete content.backgroundColor;

  const inside = await buildInnerContent(conn, content);

  if (backgroundColor && inside.extendedTextMessage) {
    inside.extendedTextMessage.backgroundArgb = backgroundColor;
  }

  /**
   * FIX GROUP MENTION
   * WA terbaru membaca group mention dari contextInfo
   */

  const contextInfo = {
    groupMentions: [
      {
        groupJid: jid,
        groupSubject: 'Group',
      },
    ],
    mentionedJid: [jid],
  };

  // Caption TIDAK diubah — dibiarkan persis seperti yang diketik user.
  // Group mention cukup lewat contextInfo di bawah; sebelumnya ` @<idgrup>`
  // ikut ditempelkan ke caption dan itu mengotori teks aslinya.

  // IMAGE
  if (inside.imageMessage) {
    inside.imageMessage.contextInfo = {
      ...(inside.imageMessage.contextInfo || {}),
      ...contextInfo,
    };
  }

  // VIDEO
  if (inside.videoMessage) {
    inside.videoMessage.contextInfo = {
      ...(inside.videoMessage.contextInfo || {}),
      ...contextInfo,
    };
  }

  // TEXT
  if (inside.extendedTextMessage) {
    inside.extendedTextMessage.contextInfo = {
      ...(inside.extendedTextMessage.contextInfo || {}),
      ...contextInfo,
    };
  }

  const messageSecret = crypto.randomBytes(32);

  // Generate wrapper
  const wrapped = {
    messageContextInfo: {
      messageSecret,
    },

    groupStatusMessageV2: {
      message: {
        ...inside,

        messageContextInfo: {
          messageSecret,
        },
      },
    },
  };

  const msg = generateWAMessageFromContent(jid, wrapped, {
    userJid: conn.user?.id,
  });
  await conn.relayMessage(jid, msg.message, { messageId: msg.key.id });
  return msg;
}

/**
 * COMMAND HANDLER
 */
async function handle(sock, messageInfo) {
  const { remoteJid, message, content, type, isQuoted, prefix, command } = messageInfo;

  try {
    /**
     * GET MEDIA
     */
    const mediaFile = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);

    const caption = content?.trim() || isQuoted?.content?.caption || '';

    /**
     * VALIDATION
     */
    if (!mediaFile && !caption) {
      return await sock.sendMessage(
        remoteJid,
        {
          text:
            `⚠️ *Format Salah*\n\n` +
            `Contoh:\n` +
            `${prefix + command} teks\n` +
            `atau reply gambar/video`,
        },
        {
          quoted: message,
        },
      );
    }

    let payload = {};

    /**
     * MEDIA MODE
     */
    if (mediaFile) {
      const mediaPath = path.join('tmp', mediaFile);

      if (!fs.existsSync(mediaPath)) {
        throw new Error(`Media tidak ditemukan: ${mediaPath}`);
      }

      const buffer = fs.readFileSync(mediaPath);

      let mediaType = type;

      // fallback detection
      if (mediaType !== 'image' && mediaType !== 'video') {
        const ext = path.extname(mediaFile).toLowerCase();

        const imageExts = ['.jpg', '.jpeg', '.png', '.webp'];

        const videoExts = ['.mp4', '.mov', '.mkv', '.webm', '.avi'];

        if (imageExts.includes(ext)) {
          mediaType = 'image';
        } else if (videoExts.includes(ext)) {
          mediaType = 'video';
        }
      }

      /**
       * IMAGE
       */
      if (mediaType === 'image') {
        payload = {
          image: buffer,

          caption: caption || ' ',

          mentions: [remoteJid],

          groupMentions: [
            {
              groupJid: remoteJid,
              groupSubject: 'Group',
            },
          ],
        };
      } else if (mediaType === 'video') {
        /**
         * VIDEO
         */
        payload = {
          video: buffer,

          caption: caption || ' ',

          mentions: [remoteJid],

          groupMentions: [
            {
              groupJid: remoteJid,
              groupSubject: 'Group',
            },
          ],
        };
      } else {
        /**
         * UNSUPPORTED
         */
        throw new Error('Tipe media tidak didukung untuk status grup');
      }
    } else {
      /**
       * TEXT ONLY
       */
      payload = {
        text: caption,

        mentions: [remoteJid],

        groupMentions: [
          {
            groupJid: remoteJid,
            groupSubject: 'Group',
          },
        ],
      };
    }

    /**
     * SEND
     */
    await groupStatus(sock, remoteJid, payload);

    /**
     * SUCCESS
     */
    await sock.sendMessage(
      remoteJid,
      {
        text: '✅ Status grup berhasil dikirim',
      },
      {
        quoted: message,
      },
    );
  } catch (err) {
    console.error('[UPS WGC ERROR]', err);

    await sock.sendMessage(
      remoteJid,
      {
        text: `❌ Gagal mengirim status grup\n\n${err.message}`,
      },
      {
        quoted: message,
      },
    );
  }
}

export default {
  handle,

  Commands: ['upswgc', 'swgc'],

  OnlyOwner: true,
  OnlyPremium: false,
};
