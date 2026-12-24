import mess from '../strings.js';
import config from '../config.js';
import { getJadwalTeks } from './participants.js';
import { isAccGroup } from './accGroups.js';
import { pesertaAdalahAdmin } from './cache.js';

export function identitasBot(sock) {
  const me = sock?.authState?.creds?.me;
  return [sock?.user?.id, sock?.user?.lid, me?.id, me?.lid].filter(Boolean);
}

export function botAdalahAdmin(sock, metadata) {
  const ids = identitasBot(sock);
  if (!ids.length || !Array.isArray(metadata?.participants)) return null;
  return pesertaAdalahAdmin(metadata.participants, ...ids);
}

export function cekSyaratJadwal(sock, groupId, metadata) {
  const masalah = [];
  if (!config.scheduled) {
    masalah.push({
      kode: 'scheduled_off',
      pesan: 'Fitur jadwal dimatikan di config bot (*scheduled: false*). Owner perlu menyalakannya lalu restart bot.',
    });
  }
  if (!isAccGroup(groupId)) {
    masalah.push({
      kode: 'belum_acc',
      pesan: 'Grup ini belum di-*.acc* owner. Bot tidak menjalankan fitur apa pun di grup yang belum di-acc.',
    });
  }
  if (botAdalahAdmin(sock, metadata) === false) {
    masalah.push({
      kode: 'bukan_admin',
      pesan: 'Bot belum menjadi *admin* grup. Hanya admin yang bisa membuka/menutup grup.',
    });
  }
  return masalah;
}

export function alasanGagalToggle(error) {
  const teks = String(error?.message || error || '');
  if (/not-authorized|forbidden|401|403|admin/i.test(teks)) {
    return 'Bot belum menjadi admin grup (WhatsApp menolak perubahan pengaturan grup).';
  }
  if (/item-not-found|404|not.*participant|gone|406/i.test(teks)) {
    return 'Bot sudah tidak berada di grup ini.';
  }
  if (/timeout|timed out|closed|connection|socket|registered meJid/i.test(teks)) {
    return `Koneksi bot ke WhatsApp sedang terputus (${teks}).`;
  }
  return teks || 'Kesalahan tidak diketahui.';
}

export function getOpenCloseText(remoteJid, action) {
  const property = action === 'open' ? 'openText' : 'closeText';
  const fallback = action === 'open' ? mess.action.grub_open : mess.action.grub_close;

  try {
    const custom = getJadwalTeks(remoteJid, property);
    if (typeof custom === 'string' && custom.trim() !== '') return custom;
  } catch {

  }

  return fallback;
}

export async function applyGroupToggle(sock, messageInfo, action) {
  const { remoteJid, message } = messageInfo;

  await sock.groupSettingUpdate(
    remoteJid,
    action === 'open' ? 'not_announcement' : 'announcement',
  );

  const responseText = getOpenCloseText(remoteJid, action);

  return sock.sendMessage(remoteJid, { text: responseText }, { quoted: message });
}
