import fs from 'fs';
import path from 'path';
import { prepareWAMessageMedia, generateWAMessageFromContent } from 'baileys';
import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';
import { getSetting, setSetting } from '../../lib/database.js';
import {
  getJpmBlacklist,
  isJpmBlacklisted,
  addJpmBlacklist,
  removeJpmBlacklist,
} from '../../lib/jpmBlacklist.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let autoJpmTimer = null;

function stopAutoJpmTimer() {
  if (autoJpmTimer) {
    clearInterval(autoJpmTimer);
    autoJpmTimer = null;
  }
}

function startAutoJpmTimer(sock, minutes, text) {
  stopAutoJpmTimer();
  const intervalMs = Math.max(5, minutes) * 60 * 1000;
  autoJpmTimer = setInterval(async () => {
    try {
      if (getSetting('autojpm_on', 'off') !== 'on') return stopAutoJpmTimer();
      const groups = await sock.groupFetchAllParticipating();
      const targets = Object.keys(groups || {}).filter((gid) => !isJpmBlacklisted(gid));
      for (const gid of targets) {
        try {
          await sock.sendMessage(gid, { text });
          await sleep(2500);
        } catch {}
      }
    } catch {}
  }, intervalMs);
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, type, prefix, command } = messageInfo;

  if (command === 'bljpm') {
    const parts = String(content || '').trim().split(/\s+/).filter(Boolean);
    const sub = (parts[0] || '').toLowerCase();

    if (!sub || sub === 'list') {
      const list = getJpmBlacklist();
      if (!list.length) {
        return await sock.sendMessage(
          remoteJid,
          { text: `ℹ️ Blacklist JPM masih kosong.\nGunakan: *${prefix}bljpm add <id_grup/channel>* atau *${prefix}bljpm del <id>*` },
          { quoted: message }
        );
      }
      return await sock.sendMessage(
        remoteJid,
        { text: `🚫 *BLACKLIST JPM (${list.length})*\n\n` + list.map((x, i) => `${i + 1}. \`${x}\``).join('\n') },
        { quoted: message }
      );
    }

    const targetId = parts[1] || remoteJid;
    if (sub === 'add') {
      const ok = addJpmBlacklist(targetId);
      return await sock.sendMessage(
        remoteJid,
        { text: ok ? `✅ \`${targetId}\` ditambahkan ke blacklist JPM.` : `ℹ️ \`${targetId}\` sudah ada di blacklist JPM.` },
        { quoted: message }
      );
    }

    if (sub === 'del' || sub === 'remove') {
      const ok = removeJpmBlacklist(targetId);
      return await sock.sendMessage(
        remoteJid,
        { text: ok ? `✅ \`${targetId}\` dihapus dari blacklist JPM.` : `ℹ️ \`${targetId}\` tidak ada di blacklist JPM.` },
        { quoted: message }
      );
    }

    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Format: *${prefix}bljpm add | del | list [id]*` },
      { quoted: message }
    );
  }

  if (command === 'autojpm') {
    const raw = String(content || '').trim();
    const lower = raw.toLowerCase();

    if (lower === 'off') {
      setSetting('autojpm_on', 'off');
      stopAutoJpmTimer();
      return await sock.sendMessage(remoteJid, { text: '🛑 *Auto JPM* dimatikan.' }, { quoted: message });
    }

    if (lower === 'on') {
      const mins = Number(getSetting('autojpm_minutes', '60')) || 60;
      const text = getSetting('autojpm_text', '');
      if (!text) {
        return await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Teks Auto JPM belum diatur. Gunakan:\n*${prefix}autojpm 60 | Teks promosi kamu*` },
          { quoted: message }
        );
      }
      setSetting('autojpm_on', 'on');
      startAutoJpmTimer(sock, mins, text);
      return await sock.sendMessage(
        remoteJid,
        { text: `✅ *Auto JPM* diaktifkan (setiap *${mins} menit*).` },
        { quoted: message }
      );
    }

    if (!raw || lower === 'status') {
      const status = getSetting('autojpm_on', 'off');
      const mins = getSetting('autojpm_minutes', '60');
      const text = getSetting('autojpm_text', '_Belum diatur_');
      return await sock.sendMessage(
        remoteJid,
        {
          text:
            `⏱️ *AUTO JPM*\n\n` +
            `• *Status:* ${status}\n` +
            `• *Interval:* ${mins} menit\n` +
            `• *Pesan:* ${text}\n\n` +
            `Atur & nyalakan: *${prefix}autojpm 60 | Pesan JPM*\n` +
            `Kontrol: *${prefix}autojpm on | off*`,
        },
        { quoted: message }
      );
    }

    const sepIdx = raw.indexOf('|');
    if (sepIdx === -1) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Format: *${prefix}autojpm <menit> | <pesan>*\nContoh: *${prefix}autojpm 60 | Open order panel murah!*` },
        { quoted: message }
      );
    }

    const mins = parseInt(raw.slice(0, sepIdx).trim(), 10);
    const text = raw.slice(sepIdx + 1).trim();
    if (!mins || mins < 5 || !text) {
      return await sock.sendMessage(
        remoteJid,
        { text: '⚠️ Interval minimal *5 menit* dan pesan tidak boleh kosong.' },
        { quoted: message }
      );
    }

    setSetting('autojpm_minutes', String(mins));
    setSetting('autojpm_text', text);
    setSetting('autojpm_on', 'on');
    startAutoJpmTimer(sock, mins, text);

    return await sock.sendMessage(
      remoteJid,
      { text: `✅ *Auto JPM* diatur & aktif setiap *${mins} menit*!` },
      { quoted: message }
    );
  }

  if (command === 'jpmswgc') {
    const text = String(content || isQuoted?.text || isQuoted?.content?.caption || '').trim();
    const mediaType = isQuoted ? isQuoted.type : type;
    const hasMedia = ['image', 'video'].includes(mediaType);

    if (!text && !hasMedia) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Masukkan teks atau reply gambar/video.\nContoh: *${prefix}jpmswgc Info penting untuk semua grup!*` },
        { quoted: message }
      );
    }

    let mediaPath;
    try {
      await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
      const groups = await sock.groupFetchAllParticipating();
      const targets = Object.keys(groups || {}).filter((gid) => !isJpmBlacklisted(gid));

      if (!targets.length) {
        return await sock.sendMessage(remoteJid, { text: 'ℹ️ Tidak ada grup target.' }, { quoted: message });
      }

      let uploaded = null;
      if (hasMedia) {
        const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
        mediaPath = path.join('tmp', media);
        const buf = fs.readFileSync(mediaPath);
        uploaded = await prepareWAMessageMedia(
          mediaType === 'video' ? { video: buf, caption: text } : { image: buf, caption: text },
          { upload: sock.waUploadToServer }
        );
      }

      let sent = 0;
      for (const gid of targets) {
        try {
          const innerMsg = uploaded
            ? uploaded
            : { extendedTextMessage: { text, backgroundArgb: 0xff1e293b } };
          const waMsg = generateWAMessageFromContent(
            gid,
            { groupStatusMessageV2: { message: innerMsg } },
            { userJid: sock.user?.id }
          );
          await sock.relayMessage(gid, waMsg.message, { messageId: waMsg.key.id });
          sent++;
          await sleep(2000);
        } catch {}
      }

      await sock.sendMessage(
        remoteJid,
        { text: `✅ *JPM Group Status selesai!* Terkirim ke *${sent}/${targets.length}* grup.` },
        { quoted: message }
      );
    } catch (err) {
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Gagal JPM SWGC: ${err?.message || err}` },
        { quoted: message }
      );
    } finally {
      if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
    }
  }
}

export default {
  handle,
  Commands: ['bljpm', 'autojpm', 'jpmswgc'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: true,
};
