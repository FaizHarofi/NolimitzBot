import axios from 'axios';
import path from 'path';
import config from '../config.js';
import { downloadQuotedMedia, downloadMedia } from './utils.js';
import { uploadImageFile } from './uploader.js';

const BASE_URL = 'https://api.autoresbot.com';

async function ambilGambarMaker(endpoint, params = {}) {
  const query = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''),
  );

  let galatTerakhir;
  for (let percobaan = 1; percobaan <= MAKS_PERCOBAAN; percobaan++) {
    try {
      return await satuPermintaan(endpoint, query);
    } catch (err) {
      galatTerakhir = err;
      if (!err.bisaDiulang || percobaan === MAKS_PERCOBAAN) break;

      console.warn(
        `[MAKER] ${endpoint} gagal (${err.message}), percobaan ${percobaan}/${MAKS_PERCOBAAN}, ulang...`,
      );
      await new Promise((r) => setTimeout(r, JEDA_ULANG_MS * percobaan));
    }
  }

  if (galatTerakhir.bisaDiulang) {
    throw new Error(`${galatTerakhir.message} (sudah dicoba ${MAKS_PERCOBAAN}x, coba lagi nanti)`);
  }
  throw galatTerakhir;
}

const MAKS_PERCOBAAN = 3;
const JEDA_ULANG_MS = 1500;

const STATUS_SEMENTARA = new Set([408, 429]);

const KETERANGAN_STATUS = {
  401: 'API key tidak valid / kedaluwarsa',
  403: 'Akses ditolak API (cek API key / paket)',
  404: 'Endpoint API tidak ditemukan',
  408: 'Permintaan ke API kehabisan waktu',
  429: 'Terlalu banyak permintaan ke API',
  500: 'Server API sedang error',
  502: 'Server API tidak merespons (bad gateway)',
  503: 'Server API sedang sibuk / maintenance',
  504: 'Server API terlalu lama merespons',
  520: 'Server API membalas tidak wajar (Cloudflare 520)',
  521: 'Server API sedang mati (Cloudflare 521)',
  522: 'Koneksi ke server API timeout (Cloudflare 522)',
  523: 'Server API tidak terjangkau (Cloudflare 523)',
  524: 'Server API terlalu lama memproses (Cloudflare 524)',
  525: 'Gagal handshake SSL ke server API (Cloudflare 525)',
  526: 'Sertifikat SSL server API tidak valid (Cloudflare 526)',
};

function galat(pesan, bisaDiulang) {
  const err = new Error(pesan);
  err.bisaDiulang = bisaDiulang;
  return err;
}

async function satuPermintaan(endpoint, query) {
  let response;
  try {
    response = await axios.get(`${BASE_URL}${endpoint}`, {
      params: { ...query, apikey: config.APIKEY },
      responseType: 'arraybuffer',
      timeout: 60000,
      validateStatus: () => true,
    });
  } catch (err) {

    const pesan =
      err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT'
        ? 'API tidak merespons (timeout)'
        : `Gagal terhubung ke API (${err.code || err.message})`;
    throw galat(pesan, true);
  }

  const { status } = response;
  const buffer = Buffer.from(response.data || []);
  const pesanApi = bacaGalatApi(buffer);

  if (status === 200 && !pesanApi) return buffer;

  const bisaDiulang = status >= 500 || STATUS_SEMENTARA.has(status) || (status === 200 && buffer.length === 0);
  const keterangan = KETERANGAN_STATUS[status] || `API membalas HTTP ${status}`;

  const pesan = status === 200 ? pesanApi : pesanApi ? `${keterangan}: ${pesanApi}` : keterangan;
  throw galat(pesan, bisaDiulang);
}

function bacaGalatApi(buffer) {
  if (buffer.length === 0) return 'Balasan API kosong';
  if (buffer[0] !== 0x7b) return null;

  try {
    const data = JSON.parse(buffer.toString('utf8'));
    return data?.message || data?.error || 'API menolak permintaan';
  } catch {
    return null;
  }
}

async function ambilFotoProfil(sock, jid) {
  if (!jid) return undefined;
  try {
    return (await sock.profilePictureUrl(jid, 'image')) || undefined;
  } catch {
    return undefined;
  }
}

function adaGambarKiriman({ type, isQuoted }) {
  return ['image', 'sticker'].includes(isQuoted ? isQuoted.type : type);
}

async function ambilGambarKiriman(messageInfo, label) {
  if (!adaGambarKiriman(messageInfo)) return undefined;

  const { message, isQuoted } = messageInfo;
  const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
  if (!media) throw new Error('Gagal mengunduh gambar dari WhatsApp, coba kirim ulang.');

  try {

    return await uploadImageFile(path.join('tmp', media), { convert: true, label });
  } catch (err) {
    throw new Error(`Gagal mengupload gambar: ${err.serverMessage || err.message}`);
  }
}

export { ambilGambarMaker, ambilFotoProfil, adaGambarKiriman, ambilGambarKiriman };
