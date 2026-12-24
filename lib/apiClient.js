import axios from 'axios';
import config from '../config.js';
import { logLine } from './errorLogger.js';

const API_BASE_URL = 'https://api.autoresbot.com';
const TIMEOUT_MS = 15000;
const RETRY_DELAYS_MS = [1000, 2000, 4000];

const RETRYABLE_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ENETUNREACH',
  'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT',
]);

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: TIMEOUT_MS,
  validateStatus: () => true,
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function errorCode(error) {
  return (
    error?.code ||
    error?.cause?.code ||
    error?.errors?.find?.((e) => e?.code)?.code ||
    null
  );
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function isServerBusyError(error) {
  return Boolean(error?.isServerBusy);
}

async function apiRequest({ feature = 'API', auth = true, ...axiosConfig }) {
  const headers = { ...(axiosConfig.headers || {}) };
  if (auth && config.APIKEY && !headers.Authorization) {
    headers.Authorization = `Bearer ${config.APIKEY}`;
  }

  const maxAttempt = RETRY_DELAYS_MS.length + 1;
  let lastProblem = '';

  for (let attempt = 1; attempt <= maxAttempt; attempt++) {
    let res;
    try {
      res = await http.request({ method: 'get', ...axiosConfig, headers });
    } catch (error) {
      const code = errorCode(error);
      if (!RETRYABLE_CODES.has(code)) throw error;

      lastProblem = code;
    }

    if (res) {
      if (!isRetryableStatus(res.status)) return res;
      lastProblem = `HTTP ${res.status}`;
    }

    const line = `[API:${feature}] percobaan ${attempt}/${maxAttempt} gagal: ${lastProblem}`;
    console.warn(line);
    logLine('api.log', line);

    if (attempt < maxAttempt) await sleep(RETRY_DELAYS_MS[attempt - 1]);
  }

  const error = new Error(`Server sedang sibuk (${lastProblem})`);
  error.code = lastProblem;
  error.isServerBusy = true;
  throw error;
}

const apiGet = (url, options = {}) => apiRequest({ ...options, method: 'get', url });

export { apiRequest, apiGet, isServerBusyError, API_BASE_URL };
export default apiRequest;
