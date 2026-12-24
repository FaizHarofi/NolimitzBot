function jelaskanGagal(pesan) {
  const isi = String(pesan || '').toLowerCase();

  if (isi.includes('reachout_restricted') || isi.includes('463')) {
    return '_Nomor bot sedang dibatasi WhatsApp, sehingga untuk sementara tidak bisa bergabung ke grup lewat link._\n_Biasanya karena terlalu sering masuk grup / mengirim pesan dalam waktu singkat. Batasan ini dari WhatsApp dan akan hilang sendiri (beberapa jam s/d beberapa hari)._\n_Solusi sekarang: minta admin grup memasukkan bot secara manual, lalu ulangi perintah tadi (bot yang sudah di grup tidak perlu join lagi)._';
  }
  if (isi.includes('not-authorized') || isi.includes('401')) {
    return '_Bot kemungkinan pernah dikeluarkan/diblokir dari grup itu._\n_Solusi: masukkan bot secara manual, lalu ulangi perintah tadi (bot yang sudah di grup tidak perlu join lagi)._';
  }
  if (isi.includes('gone') || isi.includes('410')) {
    return '_Link undangan sudah tidak berlaku (direset admin grup)._\n_Minta link yang baru._';
  }
  if (isi.includes('bad-request') || isi.includes('400') || isi.includes('invalid')) {
    return '_Link undangan tidak valid._\n_Pastikan link disalin lengkap._';
  }
  if (isi.includes('forbidden') || isi.includes('403')) {
    return '_Grup menolak bot bergabung (butuh persetujuan admin)._';
  }
  if (isi.includes('resource-limit') || isi.includes('419') || isi.includes('full')) {
    return '_Grup sudah penuh._';
  }
  if (isi.includes('timeout')) {
    return '_Server WhatsApp tidak membalas (timeout). Coba lagi sebentar lagi._';
  }
  return `_Pesan dari server: ${pesan}_`;
}

async function gabungGrupViaLink(sock, kodeInvite) {
  let jid = null;
  let sudahAnggota = false;

  try {
    jid = await sock.groupAcceptInvite(kodeInvite);
  } catch (error) {
    const pesan = String(error?.message || error);

    if (/409|conflict|already/i.test(pesan)) {
      sudahAnggota = true;
    } else {
      return { ok: false, alasan: jelaskanGagal(pesan) };
    }
  }

  return { ok: true, jid, sudahAnggota };
}

async function pastikanAnggota(sock, groupJid) {
  try {
    const metadata = await sock.groupMetadata(groupJid);
    if (!metadata?.id && !metadata?.subject) {
      return { ok: false, alasan: '_Bot tidak terdeteksi berada di dalam grup itu._' };
    }
    return { ok: true, subject: metadata.subject };
  } catch (error) {
    return {
      ok: false,
      alasan: `_Bot tidak terdeteksi berada di dalam grup itu._\n${jelaskanGagal(error?.message || error)}`,
    };
  }
}

export { gabungGrupViaLink, pastikanAnggota, jelaskanGagal };
