import { YouTubeSearch } from './ytSearch.js';

import config from '../config.js';
import { apiGet } from './apiClient.js';
import { logWithTime } from './utils.js';

const PERCOBAAN_DEFAULT = 8;
const JEDA_DEFAULT = 4000;
const JEDA_MAKS = 15000;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function ambilUrlMedia(response) {
  const kandidat = [
    response?.data?.url,
    response?.data?.result?.url,
    response?.data?.data?.url,
    response?.data?.download?.url,
    response?.data?.link,
    response?.result?.url,
    response?.url,
  ];

  return kandidat.find((url) => typeof url === 'string' && url.startsWith('http')) || null;
}

function alasanApi(response) {
  const pesan =
    response?.message || response?.msg || response?.error || response?.data?.message;
  return typeof pesan === 'string' && pesan.trim() ? pesan.trim() : null;
}

const POLA_PERCUMA_DIULANG = [
  /^Unauthorized/i,
  /^Forbidden/i,
  /^Not Found/i,
  /^Bad Request/i,
  /api ?key/i,
];

function percumaDiulang(error) {
  const pesan = String(error?.message || error || '');
  return POLA_PERCUMA_DIULANG.some((pola) => pola.test(pesan));
}

function alasanUntukUser(error) {
  const pesan = String(error?.message || error || '');

  if (/reading 'url'|tidak memuat link/i.test(pesan)) {
    return 'server downloader tidak mengembalikan link unduhan';
  }
  if (/^Unauthorized|^Forbidden|api ?key/i.test(pesan)) {
    return 'APIKEY tidak valid, kedaluwarsa, atau kuotanya habis';
  }
  if (/Too Many Requests/i.test(pesan)) {
    return 'permintaan ke server downloader sedang terlalu banyak';
  }
  if (/Internal Server Error/i.test(pesan)) {
    return 'server downloader sedang bermasalah';
  }
  if (/No response received|ETIMEDOUT|ECONNRESET|ENOTFOUND|timeout/i.test(pesan)) {
    return 'server downloader tidak merespons';
  }
  if (/^Not Found/i.test(pesan)) {
    return 'endpoint downloader tidak ditemukan';
  }
  if (/^Bad Request/i.test(pesan)) {
    return 'link yang dikirim ditolak server downloader';
  }
  if (/API menolak: /i.test(pesan)) {
    return pesan.replace(/^API menolak: /i, '');
  }

  return pesan || 'penyebab tidak diketahui';
}

async function ambilMediaDenganRetry(api, endpoint, params, opsi = {}) {
  const {
    percobaan = PERCOBAAN_DEFAULT,
    jeda = JEDA_DEFAULT,
    jedaMaks = JEDA_MAKS,
    label = endpoint,
  } = opsi;

  let errorTerakhir;

  for (let ke = 1; ke <= percobaan; ke++) {
    try {
      const response = await api.get(endpoint, params);
      const url = ambilUrlMedia(response);

      if (url) return { url, response, percobaanKe: ke };

      const alasan = alasanApi(response);
      throw new Error(
        alasan ? `API menolak: ${alasan}` : 'Response API tidak memuat link unduhan',
      );
    } catch (error) {
      errorTerakhir = error;

      if (percumaDiulang(error)) {
        error.percobaan = ke;
        error.percuma = true;
        throw error;
      }

      if (ke < percobaan) {

        const tunggu = Math.min(jeda * ke, jedaMaks);
        logWithTime(
          'DOWNLOADER',
          `${label} gagal (percobaan ${ke}/${percobaan}): ${error?.message || error} - ulang dalam ${tunggu / 1000}s`,
        );
        await delay(tunggu);
      }
    }
  }

  const akhir = errorTerakhir instanceof Error ? errorTerakhir : new Error(String(errorTerakhir));
  akhir.percobaan = percobaan;
  throw akhir;
}

function pesanGagal(jenis, error, ulangiDengan = '') {
  const alasan = alasanUntukUser(error);
  const percobaan = error?.percobaan;

  const usaha = error?.percuma
    ? '_Permintaan langsung ditolak server, jadi tidak diulang._'
    : percobaan > 1
      ? `_Sudah dicoba otomatis ${percobaan} kali, tapi tetap gagal._`
      : '_Permintaan gagal diproses._';

  const saran = error?.percuma
    ? '_Laporkan ke owner bot ya._'
    : ulangiDengan
      ? `_Coba lagi beberapa menit lagi dengan *${ulangiDengan}*_`
      : '_Silakan coba lagi beberapa menit lagi._';

  return `⚠️ _Gagal mengambil ${jenis} dari YouTube._\n\n${usaha}\n\n◧ _Penyebab: ${alasan}_\n\n${saran}`;
}

const ytScraper = new YouTubeSearch({ timeout: 15000 });

async function searchScraper(query) {
  const hasil = await ytScraper.search(query);
  const video = hasil.find((item) => item?.url);
  if (!video) return null;
  const ada = (v) => (v && v !== '-' ? v : undefined);
  return {
    url: video.url,
    title: video.title,
    thumbnail: ada(video.image_url),
    description: ada(video.description),
    seconds: typeof video.seconds === 'number' ? video.seconds : undefined,
    timestamp: ada(video.duration),
    ago: ada(video.upload_at),
    views: ada(video.views),
  };
}

async function searchApiAutoresbot(query, label) {
  const res = await apiGet('/api/downloader/youtube', {
    feature: `${label}-SEARCH`,
    auth: false,
    params: { apikey: config.APIKEY || 'APIKEY_FREE', q: query },
  });

  if (res.status !== 200 || !res.data?.status) {
    throw new Error(res.data?.message || `HTTP ${res.status}`);
  }

  const list = Array.isArray(res.data.data) ? res.data.data : [];
  const video = list.find((item) => item?.link);
  if (!video) return null;
  return {
    url: video.link,
    title: video.title,
    thumbnail: video.image,
    description: video.description,
  };
}

async function cariYouTube(query, label = 'PLAY') {
  const sumber = [
    ['scraper ytSearch', searchScraper],
    ['api autoresbot', searchApiAutoresbot],
  ];
  let lastError = null;

  for (const [nama, cari] of sumber) {
    try {
      const video = await cari(query, label);
      if (video) return video;
      console.warn(`[${label}] pencarian "${query}" via ${nama}: tidak ada hasil`);
    } catch (error) {
      lastError = error;
      console.warn(`[${label}] pencarian "${query}" via ${nama} gagal: ${error?.message || error}`);
    }
  }

  if (lastError) throw lastError;
  return null;
}

export { ambilMediaDenganRetry, cariYouTube, ambilUrlMedia, alasanApi, alasanUntukUser, pesanGagal, delay };
