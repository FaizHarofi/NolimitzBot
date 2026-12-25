import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';
import {
  setStickerCmd,
  delStickerCmd,
  lockStickerCmd,
  getStickerCmd,
  listStickerCmds,
} from '../../lib/database.js';
import { isOwner } from '../../lib/users.js';
import mess from '../../strings.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, type, isQuoted, message, senderLid } = messageInfo;

  if (command === 'listcmd') {
    const items = listStickerCmds();
    if (!items.length) {
      return await reply(m, '📭 Belum ada stiker command yang terdaftar.');
    }
    let out = `📌 *DAFTAR STICKER COMMAND* (${items.length})\n\n`;
    items.forEach((item, i) => {
      const lockTag = item.locked ? ' 🔒' : '';
      out += `${i + 1}. \`${item.hash.slice(0, 10)}...\` → \`${item.command_text}\`${lockTag}\n`;
    });
    return await reply(m, out.trimEnd());
  }

  if (command !== 'setcmd' && !isOwner(senderLid) && !isOwner(sender)) {
    return await reply(m, mess.general.isOwner);
  }

  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'sticker') {
    return await reply(m, `⚠️ Reply stiker dengan perintah *${prefix}${command}*`);
  }

  let mediaPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const bytes = fs.readFileSync(mediaPath);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');

    if (command === 'setcmd') {
      const text = (content || '').trim();
      if (!text) {
        return await reply(m, `⚠️ Contoh: reply stiker dengan *${prefix}setcmd .menu*`);
      }
      const ok = setStickerCmd(hash, text, senderLid);
      return await reply(
        m,
        ok
          ? `✅ Stiker berhasil diikat ke command \`${text}\`.`
          : '🔒 Stiker command ini sedang dikunci oleh owner.'
      );
    }

    if (command === 'delcmd') {
      const deleted = delStickerCmd(hash);
      return await reply(
        m,
        deleted ? '✅ Stiker command berhasil dihapus.' : '⚠️ Stiker ini belum terdaftar di setcmd.'
      );
    }

    if (command === 'lockcmd') {
      const cur = getStickerCmd(hash);
      if (!cur) {
        return await reply(m, '⚠️ Stiker ini belum terdaftar di setcmd.');
      }
      const nextLock = !cur.locked;
      lockStickerCmd(hash, nextLock);
      return await reply(
        m,
        nextLock
          ? '🔒 Stiker command berhasil dikunci.'
          : '🔓 Stiker command berhasil dibuka kuncinya.'
      );
    }
  } catch (err) {
    await reply(m, `🍂 Gagal memproses stiker command: ${err.message}`);
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) {
      fs.unlinkSync(mediaPath);
    }
  }
}

export default {
  handle,
  Commands: ['setcmd', 'delcmd', 'listcmd', 'lockcmd'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
