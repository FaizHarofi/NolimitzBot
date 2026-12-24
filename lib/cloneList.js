import { createBoundedMap } from './boundedStore.js';

const MASA_BERLAKU = 10 * 60 * 1000;

const HURUF = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const kodeAktif = createBoundedMap({ max: 500, ttl: MASA_BERLAKU });

function acakKode() {
  let hasil = '';
  for (let i = 0; i < 6; i++) {
    hasil += HURUF[Math.floor(Math.random() * HURUF.length)];
  }
  return hasil;
}

function buatKodeClone(sumberJid, pembuat) {
  let kode = acakKode();

  while (kodeAktif.get(kode)) kode = acakKode();

  kodeAktif.set(kode, { sumberJid, pembuat, dibuat: Date.now() });

  return { kode, kedaluwarsa: MASA_BERLAKU };
}

function ambilKodeClone(kode) {
  return kodeAktif.get(String(kode || '').trim().toUpperCase());
}

function hapusKodeClone(kode) {
  return kodeAktif.delete(String(kode || '').trim().toUpperCase());
}

export { buatKodeClone, ambilKodeClone, hapusKodeClone, MASA_BERLAKU };
