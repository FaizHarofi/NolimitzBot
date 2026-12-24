import fs from 'fs';
import path from 'path';
import config from '../config.js';

const DEV_LOG_DIR = path.join(process.cwd(), 'logs', 'dev');

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const MAX_STRING = 500;

const enabled =
  process.env.DEV_LOG === '1' || String(config?.mode).toLowerCase() === 'development';

export const isDevLogEnabled = () => enabled;

let dirReady = false;

function ensureDir() {
  if (dirReady) return;
  fs.mkdirSync(DEV_LOG_DIR, { recursive: true });
  dirReady = true;
}

function currentFile(kind) {
  const date = new Date().toISOString().slice(0, 10);
  return path.join(DEV_LOG_DIR, `${kind}-${date}.jsonl`);
}

function rotateIfNeeded(file) {
  try {
    const { size } = fs.statSync(file);
    if (size < MAX_FILE_BYTES) return;
    fs.renameSync(file, `${file}.${Date.now()}.old`);
  } catch {

  }
}

function sanitize(value, seen = new WeakSet(), depth = 0) {
  if (value === null || value === undefined) return value;

  const type = typeof value;
  if (type === 'bigint') return `${value}n`;
  if (type === 'function') return '[Function]';
  if (type !== 'object') {
    if (type === 'string' && value.length > MAX_STRING) {
      return `${value.slice(0, MAX_STRING)}…(+${value.length - MAX_STRING} char)`;
    }
    return value;
  }

  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (value instanceof Uint8Array) return `[Uint8Array ${value.length} bytes]`;
  if (value instanceof Error) return { error: value.message, stack: value.stack };

  if (seen.has(value)) return '[Circular]';
  if (depth > 6) return '[Terlalu dalam]';
  seen.add(value);

  if (Array.isArray(value)) {

    const items = value.slice(0, 30).map((v) => sanitize(v, seen, depth + 1));
    if (value.length > 30) items.push(`…(+${value.length - 30} item)`);
    return items;
  }

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    out[key] = sanitize(val, seen, depth + 1);
  }
  return out;
}

export function devlog(kind, data) {
  if (!enabled) return;

  try {
    ensureDir();
    const file = currentFile(kind);
    rotateIfNeeded(file);

    const entry = { t: new Date().toISOString(), ...sanitize(data) };
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, 'utf8');
  } catch {

  }
}

export function devDetect(fitur, detail = {}) {
  if (!enabled) return;
  try {
    console.log(`[DEV MODE] ${fitur} terdeteksi`, JSON.stringify(detail));
  } catch {
    console.log(`[DEV MODE] ${fitur} terdeteksi`);
  }
}

export function summarizeKey(key = {}) {
  return {
    remoteJid: key.remoteJid,
    remoteJidAlt: key.remoteJidAlt,
    participant: key.participant,
    participantAlt: key.participantAlt,
    fromMe: key.fromMe,
    id: key.id,
    isGroup: key.isGroup,
  };
}

export { DEV_LOG_DIR };
