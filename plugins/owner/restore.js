import fs from 'fs';
import path from 'path';
import { getDb, closeDatabase } from '../../lib/database.js';
import { downloadQuotedMedia } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { remoteJid, message, isQuoted, prefix, command } = messageInfo;

  if (isQuoted?.type !== 'document') {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Reply file backup *.db* (SQLite) dengan *${prefix}${command}* untuk me-restore database.` },
      { quoted: message }
    );
  }

  let mediaPath;
  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
    const media = await downloadQuotedMedia(message);
    mediaPath = path.join('tmp', media);
    const buf = fs.readFileSync(mediaPath);

    if (!buf.slice(0, 15).toString('utf8').startsWith('SQLite format 3')) {
      return await sock.sendMessage(
        remoteJid,
        { text: '❌ File bukan database SQLite (`bot.db`) yang valid.' },
        { quoted: message }
      );
    }

    const dbPath = path.join(process.cwd(), 'database', 'bot.db');
    try {
      getDb();
      closeDatabase();
    } catch {}

    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, `${dbPath}.bak`);
    }
    fs.copyFileSync(mediaPath, dbPath);

    await sock.sendMessage(
      remoteJid,
      { text: '✅ Database `bot.db` berhasil di-restore! Silakan ketik *.restart* agar bot memuat database baru.' },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal restore database: ${err?.message || err}` },
      { quoted: message }
    );
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
  }
}

export default {
  handle,
  Commands: ['restore'],
  OnlyPremium: false,
  OnlyOwner: true,
};
