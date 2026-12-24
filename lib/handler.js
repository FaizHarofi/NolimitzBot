import fs from 'fs';
import path from 'path';
import config from '../config.js';
import { logWithTime } from './utils.js';
import { logHandlerError } from './errorLogger.js';
import { pathToFileURL } from 'url';
import { chatError } from './trace.js';

const mode = config.mode;

const handlers = [];

async function loadHandlers(dir) {
  const files = await fs.promises.readdir(dir);

  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stats = await fs.promises.stat(fullPath);

    if (stats.isDirectory()) {
      await loadHandlers(fullPath);
    } else if (file.endsWith('.js')) {
      try {
        const module = await import(pathToFileURL(fullPath).href + `?update=${Date.now()}`);
        const handler = module.default || module;

        if (typeof handler.process === 'function') {
          if (typeof handler.priority === 'undefined') {
            handler.priority = 100;
          }

          if (!handler.name) {
            handler.name = path.relative(process.cwd(), fullPath).split(path.sep).join('/');
          }
          handlers.push(handler);
        }
      } catch (err) {
        console.error(`❌ Gagal load handler ${fullPath}:`, err.message);
      }
    }
  }
}

export async function initHandlers() {

  handlers.length = 0;

  await loadHandlers(path.join(process.cwd(), 'handle'));
  handlers.sort((a, b) => a.priority - b.priority);
  logWithTime('System', `Load All Handler done... (${handlers.length} handler)`);
}

export async function preProcess(sock, messageInfo) {
  for (const handler of handlers) {
    try {
      const result = await handler.process(sock, messageInfo);

      if (result === false) {

        if (messageInfo) messageInfo.dihentikanOleh = handler.name || 'anonymous';
        logWithTime('System', `Handler ${handler.name || 'anonymous'} menghentikan pemrosesan.`);
        return false;
      }
    } catch (error) {

      chatError(`Handler: ${handler.name || 'anonymous'}`, error, messageInfo);
      console.error(`Error pada handler ${handler.name || 'anonymous'}:`, error.message);

      logHandlerError(error, {
        plugin: handler.name || 'anonymous',
        command: messageInfo?.command,
        sender: messageInfo?.sender,
        remoteJid: messageInfo?.remoteJid,
      });
    }
  }

  return true;
}

export default {
  initHandlers,
  preProcess,
  handlers,
};
