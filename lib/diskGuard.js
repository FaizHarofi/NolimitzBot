import fs from 'fs';
import os from 'os';
import path from 'path';

const TMP_SISTEM = path.join(process.cwd(), 'tmp', 'sistem');
const PENANDA_RESTART = path.join(process.cwd(), 'database', '.restart-disk-penuh');

const UMUR_SISA_MS = 30 * 60 * 1000;
const INTERVAL_BERSIH_MS = 15 * 60 * 1000;

const RENTANG_ULANG_MS = 10 * 60 * 1000;

const JEDA_RESTART_MS = 60 * 60 * 1000;

const POLA_SISA_TMP = [
  /^zapo-(media|enc)-/,
  /^imgnorm_/,
  /^[0-9a-z]{4,12}\.(webp|gif|mp4|png|jpe?g|exif|bin)$/i,
];

let tmpAsli = null;
let terakhirDarurat = 0;
let sedangRestart = false;

function pakaiTmpProyek() {

  if (process.platform === 'win32') return;

  try {
    tmpAsli = os.tmpdir();
    fs.mkdirSync(TMP_SISTEM, { recursive: true });
    process.env.TMPDIR = TMP_SISTEM;
  } catch (error) {
    console.warn('[DISK] Gagal memakai folder tmp proyek:', error?.message || error);
  }
}

function hapusBerkasLama(folder, umurMs, cocok = () => true) {
  let bebas = 0;
  let entries;
  try {
    entries = fs.readdirSync(folder, { withFileTypes: true });
  } catch {
    return 0;
  }

  const batas = Date.now() - umurMs;
  for (const entry of entries) {
    if (!entry.isFile() || !cocok(entry.name)) continue;
    const berkas = path.join(folder, entry.name);
    try {
      const info = fs.statSync(berkas);
      if (info.mtimeMs > batas) continue;
      fs.unlinkSync(berkas);
      bebas += info.size;
    } catch {

    }
  }
  return bebas;
}

function bersihkanSementara(umurMs = UMUR_SISA_MS) {
  const cocokPola = (nama) => POLA_SISA_TMP.some((pola) => pola.test(nama));
  let bebas = hapusBerkasLama(TMP_SISTEM, umurMs);

  const tmpLama = tmpAsli || (process.platform === 'win32' ? null : '/tmp');
  if (tmpLama && path.resolve(tmpLama) !== path.resolve(TMP_SISTEM)) {
    bebas += hapusBerkasLama(tmpLama, umurMs, cocokPola);
  }
  return bebas;
}

const formatMB = (byte) => `${(byte / 1024 / 1024).toFixed(1)} MB`;

function bacaRestartTerakhir() {
  try {
    return Number(fs.readFileSync(PENANDA_RESTART, 'utf8')) || 0;
  } catch {
    return 0;
  }
}

async function restartKarenaDiskPenuh() {
  if (sedangRestart) return;

  const sejak = Date.now() - bacaRestartTerakhir();
  if (sejak < JEDA_RESTART_MS) {
    console.warn(
      `[DISK] Disk masih penuh, tapi bot baru restart ${Math.round(sejak / 60000)} menit lalu — restart otomatis ditahan. Kosongkan disk panel secara manual.`,
    );
    return;
  }

  sedangRestart = true;
  try {
    fs.writeFileSync(PENANDA_RESTART, String(Date.now()));
  } catch {

  }

  console.warn('[DISK] Disk tetap penuh setelah dibersihkan — bot restart otomatis...');
  try {
    const { closeDatabase } = await import('./database.js');
    closeDatabase();
  } catch {

  }

  setTimeout(() => process.exit(1), 1000);
}

function apakahDiskPenuh(error) {
  return error?.code === 'ENOSPC' || /ENOSPC|no space left on device/i.test(String(error?.message ?? error));
}

function tanganiErrorDisk(error) {
  if (!apakahDiskPenuh(error)) return false;

  const sekarang = Date.now();
  const barusDibersihkan = sekarang - terakhirDarurat < RENTANG_ULANG_MS;

  const bebas = bersihkanSementara(2 * 60 * 1000);
  console.warn(`[DISK] Disk penuh (ENOSPC) — pembersihan darurat membebaskan ${formatMB(bebas)}`);

  if (barusDibersihkan) {
    restartKarenaDiskPenuh();
  } else {
    terakhirDarurat = sekarang;
  }
  return true;
}

function mulaiPenjagaDisk() {
  pakaiTmpProyek();

  const bebas = bersihkanSementara(0);
  if (bebas > 0) console.log(`[DISK] Membersihkan ${formatMB(bebas)} berkas sementara lama`);

  setInterval(() => bersihkanSementara(), INTERVAL_BERSIH_MS).unref?.();
}

export { mulaiPenjagaDisk, tanganiErrorDisk, bersihkanSementara };
