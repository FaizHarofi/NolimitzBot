import axios from 'axios';
import FormData from 'form-data';
import { normalizeImageFile, describeImageFile, shrinkImageBuffer } from './imageNormalizer.js';
import { logApiError } from './errorLogger.js';

const UPLOAD_URL = 'https://autoresbot.com/tmp-files/upload';

const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

const http = axios.create({
  timeout: 30000,
  validateStatus: () => true,
});

function logShort(label, shortMessage, detail) {
  console.log(`[${label}] ${shortMessage}`);
  if (detail) {
    const meta = { plugin: label, command: 'upload' };

    if (detail.responseData !== undefined) {
      const body =
        typeof detail.responseData === 'string'
          ? detail.responseData
          : JSON.stringify(detail.responseData);
      meta.response = body?.slice(0, 2000);
    }
    logApiError(detail, meta);
  }
}

function formatApiResponse(res) {
  const data = res?.data;
  let detail = '';

  if (data && typeof data === 'object' && !Buffer.isBuffer(data)) {
    detail = data.message || data.error || data.msg || '';
    if (typeof detail !== 'string') detail = JSON.stringify(detail);
    if (!detail) detail = JSON.stringify(data);
    if (data.error_code && !detail.includes(data.error_code)) detail += ` (${data.error_code})`;
  } else if (data != null) {
    detail = Buffer.isBuffer(data) ? data.toString('utf8') : String(data);
    detail = detail
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  if (detail.length > 200) detail = detail.slice(0, 200) + '...';
  const status = res?.status ? `HTTP ${res.status}` : 'Tanpa respons';
  return detail ? `${status} - ${detail}` : status;
}

function formatNetworkError(error, target = 'server') {
  const code = error?.code;
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || /timeout/i.test(error?.message || '')) {
    return `Tidak ada respons dari ${target} (timeout)`;
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `Tidak bisa menghubungi ${target} (DNS gagal / tidak ada internet)`;
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') {
    return `Koneksi ke ${target} ditolak/terputus (${code})`;
  }
  return `Gagal menghubungi ${target}: ${error?.message || error}`;
}

async function uploadImageFile(filePath, { convert = true, shrink = convert, label = 'UPLOAD' } = {}) {
  let prepared = convert ? await normalizeImageFile(filePath) : await describeImageFile(filePath);

  if (prepared.converted) {
    logShort(label, `Gambar dikonversi ${prepared.detected} -> ${prepared.format}`);
  }

  if (shrink && prepared.buffer.length > UPLOAD_MAX_BYTES) {
    const sebelum = prepared.buffer.length;
    prepared = await shrinkImageBuffer(prepared.buffer, UPLOAD_MAX_BYTES);
    logShort(
      label,
      `Gambar diperkecil ${(sebelum / 1048576).toFixed(1)} MB -> ${(prepared.buffer.length / 1048576).toFixed(1)} MB`,
    );
  }

  const form = new FormData();
  form.append('file', prepared.buffer, {
    filename: `up_${Date.now()}${prepared.ext}`,
    contentType: prepared.mime,
  });

  let res;
  try {
    res = await http.post(UPLOAD_URL, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
  } catch (error) {

    const err = new Error(formatNetworkError(error, 'server upload'));
    err.serverMessage = err.message;
    err.cause = error;
    throw err;
  }

  const url = res.data?.data?.url;

  if (res.status !== 200 || res.data?.code !== 200 || !url) {
    const serverMessage = formatApiResponse(res);
    const err = new Error(serverMessage);
    err.serverMessage = serverMessage;
    err.status = res.status;
    err.responseData = res.data;
    throw err;
  }

  return url;
}

export { uploadImageFile, logShort, formatApiResponse, formatNetworkError };
