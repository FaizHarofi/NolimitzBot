import { createBoundedMap } from './boundedStore.js';

const pilihan = createBoundedMap({ max: 100, ttl: 60 * 60 * 1000 });

function simpanPilihan(ownerId, groupIds) {
  if (ownerId) pilihan.set(ownerId, groupIds);
}

function ambilPilihan(ownerId, nomor) {
  const daftar = pilihan.get(ownerId);
  if (!Array.isArray(daftar)) return null;
  return daftar[nomor - 1] || null;
}

function targetGrup({ content, senderLid, remoteJid, isGroup, prefix, command }) {
  const isi = (content || '').trim();

  if (!isi) {
    if (isGroup) return { id: remoteJid, pesan: null };
    return {
      id: null,
      pesan:
        `_⚠️ Ketik *${prefix}${command}* di dalam grup, atau sebutkan grupnya dari sini._\n\n` +
        `_Contoh:_\n_*${prefix}${command} 120363212819490620@g.us*_\n_*${prefix}${command} 3* (nomor dari ${prefix}listacc)_\n\n` +
        `_Lihat daftar grup: *${prefix}listacc*_`,
    };
  }

  if (/^\d{1,4}$/.test(isi)) {
    const dariDaftar = ambilPilihan(senderLid, Number(isi));
    if (dariDaftar) return { id: dariDaftar, pesan: null };
    return {
      id: null,
      pesan: `_⚠️ Nomor *${isi}* tidak ada di daftar._\n\n_Ketik *${prefix}listacc* dulu untuk melihat daftar grupnya._`,
    };
  }

  const id = isi.includes('@') ? isi : `${isi.replace(/\D/g, '')}@g.us`;
  if (!/^\d+@g\.us$/.test(id)) {
    return { id: null, pesan: `_⚠️ ID grup tidak valid: ${isi}_` };
  }
  return { id, pesan: null };
}

export { simpanPilihan, ambilPilihan, targetGrup };
