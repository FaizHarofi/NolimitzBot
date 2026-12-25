import fs from 'fs';
import path from 'path';
import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';
import { isJpmBlacklisted } from '../../lib/jpmBlacklist.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, type, prefix, command } = messageInfo;

  if (command === 'createch') {
    const parts = String(content || '').split('|').map((s) => s.trim());
    const name = parts[0];
    const desc = parts.slice(1).join(' | ');
    if (!name) {
      return await sock.sendMessage(
        remoteJid,
        {
          text:
            `📢 *BUAT WHATSAPP CHANNEL*\n\n` +
            `Format: *${prefix}createch Nama Channel | Deskripsi*\n` +
            `Contoh: *${prefix}createch Info Nolimitz | Update bot & info terbaru*`,
        },
        { quoted: message }
      );
    }

    try {
      await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
      const res = await sock.newsletterCreate(name, desc || '');
      const chId = res?.id || '-';
      const invite = res?.thread_metadata?.invite;
      return await sock.sendMessage(
        remoteJid,
        {
          text:
            `✅ *Channel berhasil dibuat!*\n\n` +
            `• *Nama:* ${name}\n` +
            `• *ID:* \`${chId}\`` +
            (invite ? `\n• *Link:* https://whatsapp.com/channel/${invite}` : ''),
        },
        { quoted: message }
      );
    } catch (err) {
      return await sock.sendMessage(
        remoteJid,
        { text: `❌ Gagal membuat channel: ${err?.message || err}` },
        { quoted: message }
      );
    }
  }

  if (command === 'listch') {
    try {
      await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
      const res = await sock.newsletterFetchAllParticipating();
      const channels = Object.values(res || {});
      if (!channels.length) {
        return await sock.sendMessage(
          remoteJid,
          { text: 'ℹ️ Bot belum mengikuti atau mengelola channel apa pun.' },
          { quoted: message }
        );
      }

      const lines = channels.map((ch, idx) => {
        const meta = ch.thread_metadata || {};
        const name = meta.name?.text || ch.name || 'Tanpa Nama';
        const subs = meta.subscribers_count ?? '-';
        const role = ch.viewer_metadata?.role || '-';
        const invite = meta.invite ? `https://whatsapp.com/channel/${meta.invite}` : '-';
        return (
          `${idx + 1}. *${name}*\n` +
          `   • ID: \`${ch.id}\`\n` +
          `   • Role: *${role}* | Subscriber: ${subs}\n` +
          `   • Link: ${invite}`
        );
      });

      return await sock.sendMessage(
        remoteJid,
        { text: `📢 *DAFTAR CHANNEL (${channels.length})*\n\n${lines.join('\n\n')}` },
        { quoted: message }
      );
    } catch (err) {
      return await sock.sendMessage(
        remoteJid,
        { text: `❌ Gagal mengambil daftar channel: ${err?.message || err}` },
        { quoted: message }
      );
    }
  }

  if (command === 'notifch') {
    const parts = String(content || '').split('|').map((s) => s.trim());
    const chId = parts[0];
    const mode = (parts[1] || '').toLowerCase();

    if (!chId || !chId.endsWith('@newsletter') || !['on', 'off'].includes(mode)) {
      return await sock.sendMessage(
        remoteJid,
        {
          text:
            `🔔 *NOTIFIKASI CHANNEL*\n\n` +
            `Format: *${prefix}notifch id_channel@newsletter | on/off*\n` +
            `• *on* = aktifkan notifikasi (unmute)\n` +
            `• *off* = bisukan notifikasi (mute)`,
        },
        { quoted: message }
      );
    }

    try {
      if (mode === 'off') await sock.newsletterMute(chId);
      else await sock.newsletterUnmute(chId);
      return await sock.sendMessage(
        remoteJid,
        { text: `✅ Notifikasi channel \`${chId}\` berhasil di-*${mode === 'off' ? 'mute' : 'unmute'}*.` },
        { quoted: message }
      );
    } catch (err) {
      return await sock.sendMessage(
        remoteJid,
        { text: `❌ Gagal mengubah notifikasi channel: ${err?.message || err}` },
        { quoted: message }
      );
    }
  }

  if (command === 'jpmch') {
    const text = String(content || isQuoted?.text || isQuoted?.content?.caption || '').trim();
    const mediaType = isQuoted ? isQuoted.type : type;
    const hasMedia = ['image', 'video'].includes(mediaType);

    if (!text && !hasMedia) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Masukkan teks atau reply gambar/video.\nContoh: *${prefix}jpmch Promo hari ini!*` },
        { quoted: message }
      );
    }

    let mediaPath;
    try {
      await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
      const all = await sock.newsletterFetchAllParticipating();
      const targets = Object.values(all || {}).filter((ch) => {
        const role = String(ch.viewer_metadata?.role || '').toUpperCase();
        return ['ADMIN', 'OWNER'].includes(role) && !isJpmBlacklisted(ch.id);
      });

      if (!targets.length) {
        return await sock.sendMessage(
          remoteJid,
          { text: 'ℹ️ Tidak ada channel di mana bot menjadi ADMIN/OWNER (atau semua masuk blacklist).' },
          { quoted: message }
        );
      }

      let mediaBuf = null;
      if (hasMedia) {
        const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
        mediaPath = path.join('tmp', media);
        mediaBuf = fs.readFileSync(mediaPath);
      }

      let sentCount = 0;
      for (const ch of targets) {
        try {
          const payload = hasMedia
            ? mediaType === 'video'
              ? { video: mediaBuf, caption: text }
              : { image: mediaBuf, caption: text }
            : { text };
          await sock.sendMessage(ch.id, payload);
          sentCount++;
          await sleep(1500);
        } catch {}
      }

      await sock.sendMessage(
        remoteJid,
        { text: `✅ *JPM Channel selesai!* Terkirim ke *${sentCount}/${targets.length}* channel.` },
        { quoted: message }
      );
    } catch (err) {
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Gagal JPM Channel: ${err?.message || err}` },
        { quoted: message }
      );
    } finally {
      if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
    }
  }
}

export default {
  handle,
  Commands: ['createch', 'listch', 'notifch', 'jpmch'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: true,
};
