import fs from 'fs';
import { spawn } from 'child_process';
import { closeDatabase } from '../../lib/database.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RESTARTING_FILE = 'restaring.txt';

function saveRestartTarget(jid, key, msgContent) {
  try {
    let entries = [];
    if (fs.existsSync(RESTARTING_FILE)) {
      const raw = fs.readFileSync(RESTARTING_FILE, 'utf-8').trim();
      if (raw) {
        entries = raw
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            if (line.startsWith('{')) {
              try {
                return JSON.parse(line);
              } catch {
                return null;
              }
            }
            return { jid: line };
          })
          .filter(Boolean);
      }
    }

    const exists = entries.some((e) => e.jid === jid && e.key?.id === key?.id);
    if (!exists) {
      entries.push({
        jid,
        key,
        message: msgContent || { conversation: '.restart' },
      });
    }

    fs.writeFileSync(
      RESTARTING_FILE,
      entries.map((e) => JSON.stringify(e)).join('\n'),
    );
  } catch (error) {
    console.error('Gagal menyimpan target restart:', error);
  }
}

async function handle(sock, messageInfo) {
  const { remoteJid, message } = messageInfo;

  try {
    // Kirim reaksi ⏰ sebagai tanda proses restart dimulai
    await sock.sendMessage(remoteJid, {
      react: { text: '⏳', key: message.key },
    });

    saveRestartTarget(remoteJid, message.key, message.message);

    await sock.sendMessage(
      remoteJid,
      {
        text: '♻️ _Bot sedang restart... notifikasi akan dikirim setelah bot online kembali._',
      },
      { quoted: message },
    );

    await sleep(1500);

    try {
      sock.ev?.removeAllListeners?.();
      sock.end?.(undefined);
    } catch {}
    try {
      closeDatabase();
    } catch {}

    // Di Pterodactyl, keluar dengan exit code 1 agar Daemon otomatis me-restart container
    // dengan bersih tanpa proses ganda. Di luar Pterodactyl, spawn proses baru lalu exit.
    if (fs.existsSync('/home/container')) {
      process.exit(1);
    } else {
      const child = spawn(process.execPath, ['index.js'], {
        detached: true,
        stdio: 'inherit',
      });
      child.unref();
      process.exit(0);
    }
  } catch (error) {
    console.error('Terjadi kesalahan:', error);
  }
}

export default {
  handle,
  Commands: ['restart'],
  OnlyPremium: false,
  OnlyOwner: true,
};
