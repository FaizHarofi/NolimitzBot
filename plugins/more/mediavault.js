import fs from 'fs';
import path from 'path';
import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';
import { isOwner } from '../../lib/users.js';

const VAULT_ROOT = path.join(process.cwd(), 'database', 'vault');

function getVaultDir(type) {
  const dir = path.join(VAULT_ROOT, type);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function safeName(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, type, sender, senderLid, prefix, command } = messageInfo;

  const isAdd = command.startsWith('add');
  const isDel = command.startsWith('del');
  const isList = command.startsWith('list');
  const mediaKind = command.endsWith('vn') ? 'vn' : command.endsWith('sticker') ? 'sticker' : 'image';
  const dir = getVaultDir(mediaKind);

  if (isList) {
    const files = fs.readdirSync(dir).map((f) => f.replace(/\.[^.]+$/, ''));
    if (!files.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Vault *${mediaKind}* masih kosong.` },
        { quoted: message }
      );
    }
    return await sock.sendMessage(
      remoteJid,
      { text: `📦 *Daftar ${mediaKind.toUpperCase()} (${files.length}):*\n` + files.map((n, i) => `${i + 1}. ${n}`).join('\n') },
      { quoted: message }
    );
  }

  const keyName = safeName(content);
  if (!keyName) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan nama item.\nContoh: *${prefix}${command} ketawa*` },
      { quoted: message }
    );
  }

  if (isDel) {
    if (!isOwner(senderLid) && !isOwner(sender)) {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Hanya owner yang bisa menghapus vault.' }, { quoted: message });
    }
    const target = fs.readdirSync(dir).find((f) => f.replace(/\.[^.]+$/, '') === keyName);
    if (!target) {
      return await sock.sendMessage(remoteJid, { text: `⚠️ *${keyName}* tidak ditemukan.` }, { quoted: message });
    }
    fs.unlinkSync(path.join(dir, target));
    return await sock.sendMessage(remoteJid, { text: `✅ *${keyName}* dihapus dari vault ${mediaKind}.` }, { quoted: message });
  }

  if (isAdd) {
    const mediaType = isQuoted ? isQuoted.type : type;
    const expected = mediaKind === 'vn' ? 'audio' : mediaKind;
    if (mediaType !== expected) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Reply media bertipe *${expected}* untuk disimpan sebagai *${keyName}*.` },
        { quoted: message }
      );
    }
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    if (!media) {
      return await sock.sendMessage(remoteJid, { text: '❌ Gagal mengunduh media.' }, { quoted: message });
    }
    const tmpPath = path.join('tmp', media);
    const ext = path.extname(tmpPath) || (mediaKind === 'vn' ? '.ogg' : mediaKind === 'sticker' ? '.webp' : '.jpg');
    fs.copyFileSync(tmpPath, path.join(dir, `${keyName}${ext}`));
    if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    return await sock.sendMessage(
      remoteJid,
      { text: `✅ Berhasil menyimpan *${keyName}*! Panggil dengan *${prefix}get${mediaKind} ${keyName}*.` },
      { quoted: message }
    );
  }

  // getvn / getsticker / getimage
  const found = fs.readdirSync(dir).find((f) => f.replace(/\.[^.]+$/, '') === keyName);
  if (!found) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ *${keyName}* tidak ada di vault ${mediaKind}. Cek *${prefix}list${mediaKind}*.` },
      { quoted: message }
    );
  }

  const buf = fs.readFileSync(path.join(dir, found));
  if (mediaKind === 'vn') {
    await sock.sendMessage(remoteJid, { audio: buf, mimetype: 'audio/mp4', ptt: true }, { quoted: message });
  } else if (mediaKind === 'sticker') {
    await sock.sendMessage(remoteJid, { sticker: buf }, { quoted: message });
  } else {
    await sock.sendMessage(remoteJid, { image: buf, caption: `🖼️ *${keyName}*` }, { quoted: message });
  }
}

export default {
  handle,
  Commands: [
    'addvn', 'getvn', 'listvn', 'delvn',
    'addsticker', 'getsticker', 'liststicker', 'delsticker',
    'addimage', 'getimage', 'listimage', 'delimage',
  ],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
