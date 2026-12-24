import config from '../config.js';
import { parseOwnerEntry } from './users.js';

const reportedErrors = new Map();
const REPORT_COOLDOWN_MS = 60 * 60 * 1000; // 1 jam per kombinasi command + error

function getPrimaryOwnerJid() {
  const entries = Array.isArray(config?.owner_number) ? config.owner_number : [];
  for (const entry of entries) {
    const { id } = parseOwnerEntry(entry);
    if (!id) continue;
    const digits = id.includes('@') ? id.split('@')[0] : id.replace(/[^0-9]/g, '');
    if (digits) return `${digits}@s.whatsapp.net`;
  }
  return null;
}

function shouldNotifyOwner(key) {
  const now = Date.now();
  const lastSent = reportedErrors.get(key);
  if (lastSent && now - lastSent < REPORT_COOLDOWN_MS) {
    return false;
  }
  reportedErrors.set(key, now);
  return true;
}

export async function reportPluginError(sock, { command, prefix, error, messageInfo }) {
  const { remoteJid, message, isGroup, pushName, senderLid } = messageInfo || {};
  const cmdLabel = `${prefix || '.'}${command || 'unknown'}`;
  const errMsg = error?.message || String(error || 'Unknown error');

  // 1. Balas singkat ke chat asal agar user tahu bot merespons
  if (remoteJid) {
    await sock
      .sendMessage(
        remoteJid,
        { text: `⚠️ _Maaf, fitur *${cmdLabel}* sedang mengalami gangguan._` },
        message ? { quoted: message } : undefined
      )
      .catch(() => {});
  }

  // 2. Kirim detail ke owner (sekali per 1 jam untuk error yang sama)
  const dedupKey = `${command}:${errMsg}`;
  if (!shouldNotifyOwner(dedupKey)) return;

  const ownerJid = getPrimaryOwnerJid();
  if (!ownerJid || ownerJid === remoteJid) return;

  const stackPreview = String(error?.stack || '')
    .split('\n')
    .slice(0, 4)
    .join('\n')
    .trim();

  const chatLabel = isGroup ? `Grup (${remoteJid})` : `Private (${remoteJid})`;
  const reportText =
    `🚨 *LAPORAN ERROR FITUR*\n\n` +
    `• *Command:* \`${cmdLabel}\`\n` +
    `• *Lokasi:* ${chatLabel}\n` +
    `• *User:* ${pushName || 'Unknown'} (${senderLid || '-'})\n` +
    `• *Error:* ${errMsg}` +
    (stackPreview ? `\n\n\`\`\`\n${stackPreview}\n\`\`\`` : '');

  await sock.sendMessage(ownerJid, { text: reportText }).catch(() => {});
}
