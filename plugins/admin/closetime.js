import mess from '../../strings.js';
import { getGroupMetadata } from '../../lib/cache.js';
import { isOwner } from '../../lib/users.js';

const activeTimers = new Map();

function parseDurationMs(input) {
  const match = String(input || '').trim().toLowerCase().match(/^(\d+)\s*(detik|d|s|menit|m|jam|j|h)?$/);
  if (!match) return null;
  const val = parseInt(match[1], 10);
  if (!val || val <= 0) return null;
  const unit = match[2] || 'menit';
  if (['detik', 'd', 's'].includes(unit)) return val * 1000;
  if (['jam', 'j', 'h'].includes(unit)) return val * 3600 * 1000;
  return val * 60 * 1000;
}

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, sender, senderLid, content, prefix, command } = messageInfo;
  if (!isGroup) return;

  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  if (!groupMetadata?.participants) return;

  const isAdmin = groupMetadata.participants.some(
    (p) => (p.phoneNumber === sender || p.id === senderLid) && p.admin
  );
  if (!isAdmin && !isOwner(senderLid) && !isOwner(sender)) {
    return await sock.sendMessage(remoteJid, { text: mess.general.isAdmin }, { quoted: message });
  }

  const ms = parseDurationMs(content);
  if (!ms || ms > 24 * 3600 * 1000) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `⏱️ *Timer Grup*\n\n` +
          `Format: *${prefix}${command} <durasi>* (maks 24 jam)\n` +
          `Contoh:\n` +
          `• *${prefix}closetime 10 menit*\n` +
          `• *${prefix}opentime 1 jam*`,
      },
      { quoted: message }
    );
  }

  const isClose = command === 'closetime';
  const key = `${remoteJid}:${command}`;
  if (activeTimers.has(key)) clearTimeout(activeTimers.get(key));

  const timer = setTimeout(async () => {
    activeTimers.delete(key);
    try {
      await sock.groupSettingUpdate(remoteJid, isClose ? 'announcement' : 'not_announcement');
      await sock.sendMessage(remoteJid, {
        text: isClose
          ? '🔒 _Timer selesai — grup telah ditutup._'
          : '🔓 _Timer selesai — grup telah dibuka._',
      });
    } catch {}
  }, ms);

  activeTimers.set(key, timer);
  await sock.sendMessage(
    remoteJid,
    {
      text: `⏳ Grup akan *${isClose ? 'ditutup' : 'dibuka'}* otomatis dalam *${content.trim()}*.`,
    },
    { quoted: message }
  );
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['closetime', 'opentime'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
