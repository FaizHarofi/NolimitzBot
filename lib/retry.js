import { logLine } from './errorLogger.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function retryRequest(fn, options = {}) {
  const { maxRetry = 3, label = 'RETRY', logFile = 'api.log' } = options;

  let lastError;

  for (let attempt = 1; attempt <= maxRetry; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      lastError = error;

      const status =
        error?.response?.status ||
        error?.status ||
        error?.code ||
        error?.cause?.code ||
        error?.cause?.message ||
        error?.message ||
        'unknown';

      logLine(logFile, `[${label}] Attempt: ${attempt} Error: ${status}`);
      console.warn(`[${label}] Attempt: ${attempt} Error: ${status}`);

      if (attempt >= maxRetry) break;

      await sleep(attempt * 1000);
    }
  }

  throw lastError;
}

export { retryRequest };
export default retryRequest;
