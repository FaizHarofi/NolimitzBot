import config from '../config.js';
import mess from '../strings.js';
import { findSewa, deleteSewa, updateSewa, listSewa } from './sewa.js';
import { getGroupMetadata, sessions } from './cache.js';
import { listOwner } from './users.js';
import { selisihHari, danger, logTracking } from './utils.js';
import { logLine } from './errorLogger.js';
import { createBoundedSet } from './boundedStore.js';

export const HARI_PERINGATAN = 3;

const INTERVAL_CEK_MS = 5 * 60 * 1000;

const JEDA_CEK_PERTAMA_MS = 60 * 1000;

const JEDA_ANTAR_GRUP_MS = 3000;

const catat = (pesan) => {
  console.log(`[SEWA] ${pesan}`);
  logLine('sewa.log', pesan);
};

const sedangDiproses = new Set();

const peringatanDicoba = createBoundedSet({ max: 5000, ttl: 24 * 60 * 60 * 1000 });

const jeda = (ms) => new Promise((r) => setTimeout(r, ms));

async function cariNomorOwner(sock) {
  for (const entri of listOwner() || []) {
    const digit = String(entri ?? '').replace(/[^0-9]/g, '');
    if (!digit) continue;

    try {
      const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(`${digit}@lid`);
      if (pn) return pn.split('@')[0].split(':')[0];
    } catch {

    }

    if (String(entri).endsWith('@lid')) continue;

    try {
      const hasil = await sock?.onWhatsApp?.(`${digit}@s.whatsapp.net`);
      if (Array.isArray(hasil) && hasil[0]?.exists === true) return digit;
    } catch {

    }
  }
  return null;
}

async function isiNomorOwner(sock, teks) {
  const nomor = await cariNomorOwner(sock);
  if (nomor) return teks.replace(/@ownernumber/g, nomor);

  const petunjuk = `Ketik *${config.prefix?.[0] ?? '.'}owner* untuk melihat kontak owner`;
  return teks
    .replace(/(?:https?:\/\/)?wa\.me\/@ownernumber/gi, petunjuk)
    .replace(/@ownernumber/g, petunjuk);
}

const SUDAH_TIDAK_DI_GRUP = /item-not-found|not.*(member|participant)|\bgone\b|\b404\b|\b406\b/i;

async function keluarGrup(sock, groupId, maks = 3) {
  let galat = null;
  for (let percobaan = 1; percobaan <= maks; percobaan++) {
    try {
      logTracking(`Sewa - keluar dari grup ${groupId}`);
      await sock.groupLeave(groupId);
      return { ok: true };
    } catch (err) {
      galat = err;
      const teks = String(err?.message || err);
      if (SUDAH_TIDAK_DI_GRUP.test(teks)) return { ok: true, alasan: `bot sudah tidak di grup (${teks})` };
      catat(`${groupId} gagal keluar (percobaan ${percobaan}/${maks}): ${teks}`);
      if (percobaan < maks) await jeda(2000 * percobaan);
    }
  }
  return { ok: false, alasan: String(galat?.message || galat) };
}

const mentionPeserta = async (sock, groupId) => {
  try {
    const metadata = await getGroupMetadata(sock, groupId);
    return (metadata?.participants || []).map((p) => p.id).filter(Boolean);
  } catch {
    return [];
  }
};

export async function prosesSewaHabis(sock, groupId, dataSewa, quoted) {
  if (sedangDiproses.has(groupId)) return false;
  sedangDiproses.add(groupId);

  try {
    if (dataSewa.outNotified !== dataSewa.expired && mess.handler.sewa_out) {
      try {
        const teks = await isiNomorOwner(sock, mess.handler.sewa_out);
        logTracking(`Sewa - kirim notif sewa habis ke ${groupId}`);
        await sock.sendMessage(
          groupId,
          { text: teks, mentions: await mentionPeserta(sock, groupId) },
          quoted ? { quoted } : {},
        );
      } catch (err) {

        catat(`${groupId} pesan sewa habis gagal terkirim: ${err?.message || err}`);
      }
      await updateSewa(groupId, { outNotified: dataSewa.expired });
    }

    const hasil = await keluarGrup(sock, groupId);
    if (!hasil.ok) {
      catat(`${groupId} GAGAL keluar grup, akan dicoba lagi otomatis: ${hasil.alasan}`);
      danger('Sewa Habis', `Gagal keluar grup : ${groupId} (dicoba lagi nanti)`);
      return false;
    }

    await deleteSewa(groupId);
    catat(`${groupId} sewa habis -> keluar grup${hasil.alasan ? ` (${hasil.alasan})` : ''}, data sewa dihapus`);
    danger('Sewa Habis', `Berhasil keluar Grub :  ${groupId}`);
    return true;
  } finally {
    sedangDiproses.delete(groupId);
  }
}

export async function kirimPeringatanSewa(sock, groupId, dataSewa, quoted) {
  if (dataSewa.notifiedExpired === dataSewa.expired) return false;
  if (!mess.handler.sewa_notif) return false;
  if (sedangDiproses.has(groupId) || peringatanDicoba.has(groupId)) return false;

  sedangDiproses.add(groupId);
  peringatanDicoba.add(groupId);

  try {
    const teks = mess.handler.sewa_notif.replace('@date', selisihHari(dataSewa.expired));
    logTracking(`Sewa - kirim notif sewa ke ${groupId}`);
    await sock.sendMessage(
      groupId,
      { text: teks, mentions: await mentionPeserta(sock, groupId) },
      quoted ? { quoted } : {},
    );
    await updateSewa(groupId, { notifiedExpired: dataSewa.expired });
    catat(`${groupId} peringatan sewa (${selisihHari(dataSewa.expired)}) terkirim`);
    return true;
  } catch (err) {
    catat(`${groupId} peringatan sewa gagal terkirim: ${err?.message || err}`);
    return false;
  } finally {
    sedangDiproses.delete(groupId);
  }
}

export function statusSewa(dataSewa, now = Date.now()) {
  const sisa = Number(dataSewa?.expired) - now;
  if (!Number.isFinite(sisa)) return 'aktif';
  if (sisa <= 0) return 'habis';
  if (sisa <= HARI_PERINGATAN * 24 * 60 * 60 * 1000) return 'segera';
  return 'aktif';
}

let timer = null;
let berjalan = false;

function sockUtama() {
  return sessions.get('session') || null;
}

export async function cekSewaSekarang(sock = sockUtama()) {
  const ringkasan = { habis: 0, keluar: 0, peringatan: 0 };
  if (berjalan) return ringkasan;
  if (!sock || (sock.sessionReady && !sock.sessionReady())) return ringkasan;

  berjalan = true;
  try {
    const semua = (await listSewa()) || {};
    const now = Date.now();

    for (const [groupId, dataSewa] of Object.entries(semua)) {
      if (!groupId.endsWith('@g.us')) continue;
      const status = statusSewa(dataSewa, now);

      if (status === 'habis') {
        ringkasan.habis++;
        if (await prosesSewaHabis(sock, groupId, dataSewa)) ringkasan.keluar++;
        await jeda(JEDA_ANTAR_GRUP_MS);
      } else if (status === 'segera') {
        if (await kirimPeringatanSewa(sock, groupId, dataSewa)) {
          ringkasan.peringatan++;
          await jeda(JEDA_ANTAR_GRUP_MS);
        }
      }
    }
  } catch (err) {
    catat(`pengecekan berkala error: ${err?.message || err}`);
  } finally {
    berjalan = false;
  }

  if (ringkasan.habis || ringkasan.peringatan) {
    catat(
      `cek berkala: ${ringkasan.habis} sewa habis (${ringkasan.keluar} sudah keluar), ` +
        `${ringkasan.peringatan} peringatan dikirim`,
    );
  }
  return ringkasan;
}

export function mulaiCekSewa() {
  setTimeout(() => cekSewaSekarang().catch(() => {}), JEDA_CEK_PERTAMA_MS);
  if (timer) return;
  timer = setInterval(() => cekSewaSekarang().catch(() => {}), INTERVAL_CEK_MS);
  timer.unref?.();
}
