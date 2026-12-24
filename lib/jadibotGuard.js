import { sessions } from './cache.js';
import { getExpiredJadibot, updateJadibot } from './jadibot.js';
import { logWithTime } from './utils.js';

async function hentikanJadibot(number) {
  try {
    const sockSesi = sessions.get(`session/${number}`);
    if (sockSesi) {
      try {
        await sockSesi.ws?.close?.();
      } catch {

      }
      sessions.delete(`session/${number}`);
    }
    await updateJadibot(number, 'stop');
    logWithTime('Jadibot', `Masa aktif ${number} habis — dihentikan otomatis`, 'merah');
  } catch (error) {
    console.warn(`[JADIBOT] Gagal menghentikan ${number}: ${error?.message || error}`);
  }
}

async function periksaKedaluwarsa() {
  let kadaluarsa = [];
  try {
    kadaluarsa = getExpiredJadibot();
  } catch (error) {
    console.warn(`[JADIBOT] Gagal membaca daftar kedaluwarsa: ${error?.message || error}`);
    return;
  }
  for (const number of kadaluarsa) {
    await hentikanJadibot(number);
  }
}

const INTERVAL_MS = 5 * 60 * 1000;

function mulaiPengawasJadibot() {

  periksaKedaluwarsa();
  setInterval(periksaKedaluwarsa, INTERVAL_MS).unref?.();
}

export { mulaiPengawasJadibot, periksaKedaluwarsa };
