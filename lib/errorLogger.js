import fs from 'fs';
import path from 'path';

const LOG_DIR = path.resolve(process.cwd(), 'logs');

const MAX_LOG_MB = Math.max(1, Number(process.env.LOG_MAX_MB) || 5);
const MAX_LOG_SIZE = MAX_LOG_MB * 1024 * 1024;
const MAX_LOG_FILES = Math.max(1, Number(process.env.LOG_MAX_FILES) || 3);

try {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
} catch {

}

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}

function safeStr(value, fallback = '-') {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.stack || value.message || String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function rotateIfNeeded(fullPath) {
  try {
    const stat = fs.statSync(fullPath);
    if (stat.size < MAX_LOG_SIZE) return;

    const oldest = `${fullPath}.${MAX_LOG_FILES}`;
    if (fs.existsSync(oldest)) fs.rmSync(oldest, { force: true });

    for (let i = MAX_LOG_FILES - 1; i >= 1; i--) {
      const src = `${fullPath}.${i}`;
      const dst = `${fullPath}.${i + 1}`;
      if (fs.existsSync(src)) fs.renameSync(src, dst);
    }

    fs.renameSync(fullPath, `${fullPath}.1`);
  } catch (e) {
    if (e?.code !== 'ENOENT') {
      console.error('[ERROR_LOGGER] Gagal rotasi log:', e?.message);
    }
  }
}

const THROTTLE_MS = 5000;
const lastWrite = new Map();

function signature(content) {

  const body = content.replace(/^\[[^\]]*\]\s*/, '');
  return body.slice(0, 200);
}

function appendLog(filename, content) {
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }

    const fullPath = path.join(LOG_DIR, filename);

    const sig = signature(content);
    const now = Date.now();
    const prev = lastWrite.get(filename);
    if (prev && prev.sig === sig && now - prev.ts < THROTTLE_MS) {
      prev.skipped += 1;
      prev.ts = now;
      return;
    }

    let finalContent = content;
    if (prev && prev.skipped > 0) {
      finalContent =
        `[${timestamp()}] (error identik sebelumnya diulang ${prev.skipped}x, ` +
        `disingkat)\n\n` +
        content;
    }
    lastWrite.set(filename, { sig, ts: now, skipped: 0 });

    rotateIfNeeded(fullPath);
    fs.appendFileSync(fullPath, finalContent);
  } catch (e) {

    console.error('[ERROR_LOGGER] Gagal menulis log:', e?.message);
  }
}

function formatBlock(error, meta = {}) {
  const err = error instanceof Error ? error : null;
  const lines = [
    `[${timestamp()}]`,
    '',
    `PLUGIN  : ${safeStr(meta.plugin)}`,
    `COMMAND : ${safeStr(meta.command)}`,
    `USER    : ${safeStr(meta.user || meta.sender)}`,
    `GROUP   : ${safeStr(meta.group || meta.remoteJid)}`,
  ];

  for (const [key, val] of Object.entries(meta)) {
    if (['plugin', 'command', 'user', 'sender', 'group', 'remoteJid'].includes(key)) continue;
    lines.push(`${key.toUpperCase()} : ${safeStr(val)}`);
  }

  lines.push('');
  lines.push(`ERROR   :`);
  lines.push(safeStr(err ? err.message : error, String(error)));
  lines.push('');
  lines.push('STACK   :');
  lines.push(safeStr(err ? err.stack : '-'));
  lines.push('');
  lines.push('----------------------------------------');
  lines.push('');

  return lines.join('\n');
}

function logError(error, meta = {}) {
  appendLog('error.log', formatBlock(error, meta));
}

function logHandlerError(error, meta = {}) {
  appendLog('handler.log', formatBlock(error, meta));
}

function logApiError(error, meta = {}) {
  appendLog('api.log', formatBlock(error, meta));
}

function logLine(filename, message) {
  appendLog(filename, `[${timestamp()}] ${safeStr(message)}\n`);
}

export { logError, logHandlerError, logApiError, logLine, LOG_DIR };
