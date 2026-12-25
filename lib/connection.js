import config from '../config.js';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import chalk from 'chalk';
import { initAutoBackup } from './autobackup.js';
import { getSetting } from './database.js';

import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
  useSqliteAuthState,
} from 'baileys';
import NodeCache from '@cacheable/node-cache';

const store = {
  contacts: {},
};

const msgRetryCounterCache = new NodeCache();
const MAX_RECONNECT = 5;

const sessionStates = new Map();

function getSessionState(folder) {
  let state = sessionStates.get(folder);
  if (!state) {
    state = {
      reconnecting: false,
      attempts: 0,
      qrCount: 0,
      presenceTimer: null,
      clientTooOldCount: 0,
      closeAuth: null,
    };
    sessionStates.set(folder, state);
  }
  return state;
}

let cachedWaVersion = null;

async function resolveWaVersion() {
  if (cachedWaVersion) return cachedWaVersion;
  try {
    const latest = await fetchLatestBaileysVersion();
    cachedWaVersion = latest.version;
    logWithTime('System', `Versi WhatsApp Web: ${cachedWaVersion.join('.')}`);
  } catch (error) {
    logWithTime('System', `Gagal mengambil versi WA terbaru, pakai bawaan Baileys: ${error?.message || error}`);
  }
  return cachedWaVersion || undefined;
}

async function closeExistingSocket(folder) {
  const oldSock = sessions.get(folder);
  const state = sessionStates.get(folder);
  if (oldSock) {
    sessions.delete(folder);
    try {
      oldSock.ev?.removeAllListeners?.();
      oldSock.end?.(undefined);
    } catch (error) {
      console.log(`Gagal menutup socket lama (${folder}): ${error?.message || error}`);
    }
  }
  if (state?.closeAuth) {
    try {
      state.closeAuth();
    } catch {}
    state.closeAuth = null;
  }
}

const PRESENCE_REFRESH_MS = 10 * 60 * 1000;

const isAlwaysOnline = () => config.always_online !== false;

function stopPresenceKeepAlive(state) {
  if (state.presenceTimer) {
    clearInterval(state.presenceTimer);
    state.presenceTimer = null;
  }
}

function startPresenceKeepAlive(sock, state, folder) {
  stopPresenceKeepAlive(state);

  const kirimPresence = async () => {
    try {
      await sock.sendPresenceUpdate('available');
    } catch (error) {

      console.log(chalk.yellow(`Presence gagal (${folder}): ${error?.message || error}`));
    }
  };

  kirimPresence();
  state.presenceTimer = setInterval(kirimPresence, PRESENCE_REFRESH_MS);
}

global.statusConnected = global.statusConnected || {};

const pesanDiproses = createBoundedMap({ max: 20000, ttl: 10 * 60 * 1000 });

function hanyaKunciGrup(result) {

  if (result?.remoteJid === 'status@broadcast' || result?.isTagSw) return false;

  const isi = result?.message?.message;
  if (!isi || typeof isi !== 'object') return false;

  const kunci = Object.keys(isi);
  if (!kunci.includes('senderKeyDistributionMessage')) return false;

  return kunci.every((k) => k === 'senderKeyDistributionMessage' || k === 'messageContextInfo');
}

function storyBisaDibaca(pesan) {
  const key = pesan?.key;
  if (key?.remoteJid !== 'status@broadcast' || key.fromMe || !key.id) return false;
  if (!key.participant && !key.participantAlt) return false;

  const TEKNIS = new Set([
    'senderKeyDistributionMessage',
    'messageContextInfo',
    'protocolMessage',
    'reactionMessage',
  ]);
  return Object.keys(pesan.message ?? {}).some((k) => !TEKNIS.has(k));
}

function punyaIsi(result) {
  if (result?.fullText && result.fullText.trim()) return true;

  return Boolean(result?.type && result.type !== 'text' && result.type !== 'unknown');
}

const noLidNumbers = new Set();

const linkedNumbers = new Set();

async function resolveSenderLid(sock, result) {
  const { senderLid } = result;
  if (!senderLid) return;

  let pn = null;
  let lid = null;

  if (senderLid.endsWith('@lid')) {
    lid = senderLid;
    const key = result.message?.key || {};
    pn = [key.remoteJid, key.remoteJidAlt].find((j) => j?.endsWith('@s.whatsapp.net')) || null;
  } else if (senderLid.endsWith('@s.whatsapp.net')) {
    pn = senderLid;
    if (noLidNumbers.has(pn)) return;

    try {
      const found = await sock.signalRepository?.lidMapping?.getLIDForPN?.(pn);
      if (found?.endsWith('@lid')) {
        lid = found.replace(/:\d+(?=@)/, '');
        result.senderLid = lid;
      } else {
        noLidNumbers.add(pn);
      }
    } catch (error) {
      logWithTime('System', `Gagal mencari LID ${pn}: ${error?.message || error}`);
    }
  }

  if (!pn || !lid || linkedNumbers.has(pn)) return;
  linkedNumbers.add(pn);

  try {
    if (linkUserLid(pn, lid) === 'merged') {
      logWithTime('System', `Data user ${pn} disatukan ke ${lid}`);
    }
  } catch (error) {
    logWithTime('System', `Gagal menyatukan data user ${pn}: ${error?.message || error}`);
  }
}

function setStatusConnected(id, status) {
  global.statusConnected = global.statusConnected || {};
  global.statusConnected[id] = !!status;
}
import qrcode from 'qrcode-terminal';
import pino from 'pino';
const logger = pino({ level: 'silent' });

import { updateSocket } from './scheduled.js';
import { syncAlarm } from './alarm.js';
import { mulaiCekSewa } from './sewaCek.js';
import { logError } from './errorLogger.js';
import { sessions } from './cache.js';
import serializeMessage from './serializeMessage.js';
import { linkUserLid, isOwner } from './users.js';
import { isAccGroup } from './accGroups.js';
import { createBoundedMap, createBoundedSet } from './boundedStore.js';
import { getJadibot } from './jadibot.js';
import { chatMasuk, chatBerhenti, chatError, chatTahap, teksMentah } from './trace.js';

import { processMessage, participantUpdate, ensureReady } from '../nolimitz.js';

import {
  getnumberbot,
  logWithTime,
  setupSessionDirectory,
  restaring,
  success,
  danger,
  sleep,
  sendMessageWithMentionNotQuoted,
  validations,
  extractNumbers,
  getSenderType,
} from './utils.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connectToWhatsApp(folder = 'session') {
  const state_session = getSessionState(folder);
  const numbersString = extractNumbers(folder);

  const sessionId = folder === 'session' ? config.phone_number_bot : numbersString || folder;

  const dataSession = await getJadibot(numbersString);
  if (dataSession) {
    if (dataSession.status == 'stop' || dataSession.status == 'logout') {
      return;
    }
  }

  for (const { key, validValues, validate, errorMessage } of validations) {

    const pesan = () => (typeof errorMessage === 'function' ? errorMessage() : errorMessage);

    const value = config[key]?.toLowerCase();
    if (validValues && !validValues.includes(value)) {
      return danger('Error config.js', pesan());
    }
    if (validate && !validate(config[key])) {
      return danger('Error config.js', pesan());
    }
  }

  const sessionDir = path.join(process.cwd(), folder);

  const version = await resolveWaVersion();

  await closeExistingSocket(folder);
  stopPresenceKeepAlive(state_session);

  try {
    setupSessionDirectory(sessionDir);
  } catch (error) {
    console.warn('[SESSION_DIR]', error?.message || error);
  }

  const { state, saveCreds, close: closeAuth } = await useSqliteAuthState({
    dbPath: path.join(sessionDir, 'baileys.sqlite'),
  });
  state_session.closeAuth = closeAuth;

  try {
    const sysTmp = process.env.TMPDIR || path.join(process.cwd(), 'tmp', 'sistem');
    fs.mkdirSync(sysTmp, { recursive: true });
    fs.mkdirSync(path.join(process.cwd(), 'tmp', 'sistem'), { recursive: true });
  } catch {}

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    logger,
    browser: Browsers.ubuntu('Chrome'),
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger),
    },
    msgRetryCounterCache,
    connectTimeoutMs: 30_000,
    defaultQueryTimeoutMs: 60_000,
    keepAliveIntervalMs: 25_000,
    markOnlineOnConnect: isAlwaysOnline(),
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    generateHighQualityLinkPreview: true,
  });

  sessions.set(folder, sock);

  sock.ev.on('creds.update', saveCreds);

  let pairingRequested = false;

  sock.ev.on('contacts.update', (contacts) => {
    contacts.forEach((contact) => {
      store.contacts[contact.id] = contact;
    });
  });

  sock.ev.on('messages.upsert', async (m) => {

    try {

      const mentah = m?.messages?.[0];
      const jejakAwal = {
        id: mentah?.key?.id,
        remoteJid: mentah?.key?.remoteJid,
        pushName: mentah?.pushName,
        teks: teksMentah(mentah),
      };
      if (mentah && m?.type !== 'append') chatMasuk(jejakAwal);

      if (Array.isArray(m?.messages) && m.messages.length > 1 && m?.type !== 'append') {
        chatBerhenti(
          'Batch pesan',
          `event ini membawa ${m.messages.length} pesan, tapi hanya pesan ke-1 yang diproses (${m.messages.length - 1} pesan dilewati)`,
          jejakAwal,
        );
      }

      const autoreadVal = getSetting('autoread');
      const isAutoread = autoreadVal !== null ? autoreadVal === 'on' : config.autoread;

      if (isAutoread && m?.type !== 'append' && storyBisaDibaca(mentah)) {
        sock.readMessages([mentah.key]).catch((error) => {
          logWithTime('System', `Autoread story gagal: ${error?.message || error}`);
        });
      }

      if (
        mentah?.key?.remoteJid === 'status@broadcast' &&
        !mentah?.key?.fromMe &&
        m?.type !== 'append'
      ) {
        const autoStatusMode = getSetting('autostatus', 'off');
        if (autoStatusMode === 'on' || autoStatusMode === 'react') {
          sock.readMessages([mentah.key]).catch(() => {});
          if (autoStatusMode === 'react' && mentah.key.participant) {
            sock
              .sendMessage(
                'status@broadcast',
                { react: { text: '💚', key: mentah.key } },
                { statusJidList: [mentah.key.participant] },
              )
              .catch(() => {});
          }
        }
      }

      const result = serializeMessage(m, sock);
      if (!result) {
        if (mentah && m?.type !== 'append') {
          chatBerhenti('Baca pesan', 'pesan tidak bisa dibaca / disaring (lihat baris di atas)', jejakAwal);
        }
        return;
      }

      const kunciPesan = `${result.remoteJid}:${result.id}`;
      const adaIsi = punyaIsi(result);
      const isiSalinanLama = result.id ? pesanDiproses.get(kunciPesan) : undefined;

      if (result.id && isiSalinanLama !== undefined) {

        if (isiSalinanLama === true || !adaIsi) {
          chatBerhenti(
            'Saringan pesan kembar',
            isiSalinanLama === true
              ? 'pesan dengan ID sama sudah diproses'
              : 'salinan kosong, sudah ada salinan lain dengan ID sama',
            result,
          );
          return;
        }

        chatTahap('Kiriman ulang dipakai - salinan pertama kosong (kunci grup)', result);
      }

      if (result.id) pesanDiproses.set(kunciPesan, adaIsi);

      if (!adaIsi && hanyaKunciGrup(result)) {
        chatBerhenti(
          'Pesan kunci grup',
          'salinan pembagian kunci (tanpa isi) - menunggu salinan aslinya',
          result,
        );
        return;
      }

      if (!result.isGroup) await resolveSenderLid(sock, result);

      const { id, message, remoteJid, command } = result;
      const key = message.key;

      const grupDiam =
        result.isGroup &&
        !isAccGroup(remoteJid) &&
        !(isOwner(result.senderLid) || isOwner(result.sender));

      try {
        if (isAutoread && !grupDiam) {

          try {
            await sock.readMessages([key]);
          } catch (error) {
            logWithTime('System', `Autoread gagal: ${error?.message || error}`);
          }
        }
        const validPresenceUpdates = [
          'unavailable',
          'available',
          'composing',
          'recording',
          'paused',
        ];

        const presenceValid =
          validPresenceUpdates.includes(config?.PresenceUpdate) &&
          !(isAlwaysOnline() && config.PresenceUpdate === 'unavailable');

        if (presenceValid && !grupDiam) {

          try {
            await sock.sendPresenceUpdate(config.PresenceUpdate, remoteJid);
          } catch (error) {
            logWithTime('System', `PresenceUpdate gagal: ${error?.message || error}`);
          }
        } else {

        }
        await processMessage(sock, result);
      } catch (error) {
        chatError('Pemrosesan pesan', error, result);

      }
    } catch (error) {
      console.log(chalk.redBright(`Error dalam message upsert: ${error.message}`));
    }
  });

  sock.ev.on('group-participants.update', async (m) => {

    if (!m || !m.id || !m.participants || !m.action) {
      logWithTime('System', `Participant tidak valid`);
      return;
    }
    const messageInfo = {
      id: m.id,
      participants: m.participants,
      action: m.action,

      author: m.author,
      store,
    };

    try {
      await participantUpdate(sock, messageInfo);
    } catch (error) {
      console.log(chalk.redBright(`Terjadi kesalahan di participant Update: ${error}`));
    }
  });

  sock.ev.on('call', async (calls) => {
    const antiCallOn = getSetting('anticall', config.anticall ? 'on' : 'off') === 'on';
    if (!antiCallOn) return;
    for (let call of calls) {
      if (!call.isGroup && call.status === 'offer') {
        const callType = call.isVideo ? 'VIDEO' : 'SUARA';
        const userTag = `@${call.from.split('@')[0]}`;
        const statusJid = getSenderType(call.from);
        const messageText = `⚠️ _BOT TIDAK DAPAT MENERIMA PANGGILAN ${callType}._\n
_MAAF ${userTag}, KAMU AKAN DI *BLOCK*._
_Silakan Hubungi Owner Untuk Membuat Block!_
_Website: autoresbot.com/contact_`;

        logWithTime('System', `Call from ${call.from}`);

        await sendMessageWithMentionNotQuoted(sock, call.from, messageText, statusJid);
        await sleep(2000);
        await sock.updateBlockStatus(call.from, 'block');
      }
    }
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (sock?.user?.id) {
      global.phone_number_bot = getnumberbot(sock.user.id);
    }

    if (qr && config.type_connection.toLowerCase() === 'pairing') {
      if (folder !== 'session') return;
      if (!sock.authState.creds.registered && !pairingRequested) {
        pairingRequested = true;
        let phoneNumber = String(config.phone_number_bot || '').replace(/[^0-9]/g, '');
        if (phoneNumber.length < 7) {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          const tanya = (q) => new Promise((resolve) => rl.question(q, resolve));
          try {
            while (phoneNumber.length < 7) {
              const input = await tanya(
                chalk.cyan('Masukkan nomor WhatsApp bot (contoh 6281234567890): '),
              );
              phoneNumber = String(input || '').replace(/[^0-9]/g, '');
              if (phoneNumber.length < 7) {
                console.log(chalk.yellow('Nomor tidak valid, masukkan minimal 7 digit angka.'));
              }
            }
          } finally {
            rl.close();
          }
          config.phone_number_bot = phoneNumber;
          global.phone_number_bot = phoneNumber;
        }
        try {
          const code = await sock.requestPairingCode(phoneNumber);
          const formattedCode = code?.match(/.{1,4}/g)?.join('-') || code;
          console.log(chalk.blue('PHONE NUMBER: '), chalk.yellow(phoneNumber));
          console.log(chalk.blue('CODE PAIRING: '), chalk.yellow(formattedCode));
          logWithTime('System', 'Masukkan kode di HP: Perangkat Tertaut → Tautkan dengan nomor telepon');
        } catch (error) {
          pairingRequested = false;
          danger('Pairing', `Gagal meminta kode pairing: ${error?.message || error}`);
        }
      }
    }

    if (qr && config.type_connection.toLowerCase() === 'qr') {
      if (folder !== 'session') return;

      state_session.qrCount++;
      logWithTime('System', `Menampilkan QR (${state_session.qrCount}/5)`);

      qrcode.generate(qr, { small: true });

      if (state_session.qrCount >= 5) {
        console.log('Terlalu banyak QR. Stop.');
        process.exit(0);
      }
    }

    if (connection === 'open') {
      state_session.attempts = 0;
      state_session.reconnecting = false;
      state_session.clientTooOldCount = 0;
      state_session.qrCount = 0;

      setStatusConnected(sessionId, true);

      const isSession = folder === 'session';
      success(isSession ? 'System' : 'Jadibot', 'Koneksi Terhubung');

      ensureReady();

      if (isAlwaysOnline()) {
        startPresenceKeepAlive(sock, state_session, folder);
      } else {
        stopPresenceKeepAlive(state_session);
      }

      if (isSession) {
        try {
          const restartTargets = await restaring();
          const targets = restartTargets
            ? restartTargets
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
                .filter((t) => t?.jid)
            : [];

          let allNotificationsSent = true;

          for (const target of targets) {
            try {
              if (target.key) {
                await sock
                  .sendMessage(target.jid, {
                    react: { text: '✅', key: target.key },
                  })
                  .catch(() => {});
              }
              const quotedMsg = target.key
                ? {
                    key: target.key,
                    message: target.message || { conversation: '.restart' },
                  }
                : undefined;
              const notifText =
                target.type === 'update'
                  ? target.sha
                    ? `✅ _Update ke commit \`${target.sha}\` berhasil diterapkan dan bot kembali online._`
                    : '✅ _Update berhasil diterapkan dan bot kembali online._'
                  : '✅ _Bot berhasil online kembali setelah restart._';
              await sock.sendMessage(
                target.jid,
                { text: notifText },
                quotedMsg ? { quoted: quotedMsg } : undefined,
              );
            } catch (error) {
              allNotificationsSent = false;
              console.log(
                chalk.redBright(`Gagal kirim notif restart ke ${target.jid}: ${error.message}`),
              );
            }
          }

          if (targets.length > 0 && allNotificationsSent) {
            const restartingFilePath = path.join(process.cwd(), 'restaring.txt');
            if (fs.existsSync(restartingFilePath)) {
              fs.unlinkSync(restartingFilePath);
            }
          }
        } catch (error) {
          console.log(chalk.redBright(`Gagal kirim notif restart: ${error.message}`));
        }
      }

      if (isSession) {
        initAutoBackup(sock);
      }

      try {
        updateSocket(sock);
      } catch (error) {
        console.error('Error updating scheduled tasks:', error);
      }

      if (isSession) {
        try {
          syncAlarm(sock);
        } catch (error) {
          console.error('Error menjadwalkan alarm:', error);
        }

        try {
          mulaiCekSewa();
        } catch (error) {
          console.error('Error memulai cek sewa:', error);
        }
      }
      return;
    }

    if (connection === 'close') {
      if (state_session.reconnecting) return;

      state_session.reconnecting = true;
      state_session.attempts++;

      const statusCode = lastDisconnect?.error?.output?.statusCode;
      const code = typeof statusCode === 'number' ? statusCode : null;
      const reason = lastDisconnect?.error?.message || 'unknown';

      console.log(
        chalk.yellow(
          `Reconnect ${state_session.attempts}/${MAX_RECONNECT} | Reason: ${reason}${code ? ` (${code})` : ''}`,
        ),
      );

      setStatusConnected(sessionId, false);
      sessions.delete(folder);

      stopPresenceKeepAlive(state_session);

      try {
        sock.ev.removeAllListeners();
        sock.end?.(undefined);
      } catch (e) {
        console.log('Cleanup error:', e.message);
      }
      if (state_session.closeAuth) {
        try {
          state_session.closeAuth();
        } catch {}
        state_session.closeAuth = null;
      }

      if (code === DisconnectReason.loggedOut || code === 401 || code === 516) {
        console.log(chalk.bgRed(`Session Logged Out (${reason}). Stop reconnect.`));
        console.log(
          chalk.yellow(
            `Perangkat tidak lagi tertaut. Hapus folder "${folder}" lalu jalankan ulang bot untuk pairing/scan ulang.`,
          ),
        );

        if (folder === 'session') {
          try {
            const { sendTelegramText, isTelegramConfigured } = await import('./telegramBackup.js');
            if (isTelegramConfigured()) {
              const waktu = new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
              await sendTelegramText(
                `⚠️ <b>Bot WhatsApp Logout</b>\n\n` +
                  `Nomor: <code>${config.phone_number_bot || '-'}</code>\n` +
                  `Alasan: <code>${reason}${code ? ` (${code})` : ''}</code>\n` +
                  `Waktu: ${waktu}\n\n` +
                  `Sesi terputus/hilang. Hapus folder "session" lalu jalankan ulang bot untuk pairing/scan ulang.`,
              );
            }
          } catch (e) {
            console.warn('[TELEGRAM] Notifikasi logout dilewati:', e?.message || e);
          }
        }

        state_session.reconnecting = false;
        return;
      }

      if (state_session.attempts >= MAX_RECONNECT) {
        console.log(chalk.bgRed('Max reconnect reached. Stop.'));
        state_session.reconnecting = false;
        return;
      }

      if (code === 405) {
        state_session.clientTooOldCount++;
        cachedWaVersion = null;
        if (state_session.clientTooOldCount >= 2) {
          console.log(
            chalk.bgYellow.black(
              `405 berulang (${state_session.clientTooOldCount}x): versi klien ditolak WhatsApp.`,
            ),
          );
          console.log(
            chalk.yellow(
              'Saran: update baileys (ketik .updatebaileys / npm install baileys@latest). ' +
                `Jika tetap 405, hapus folder "${folder}" lalu pairing ulang.`,
            ),
          );
        }
        console.log('Client too old (405). Mengambil versi WA terbaru, reconnect in 5s...');
        await delay(5000);
      } else if (
        code === DisconnectReason.restartRequired ||
        code === DisconnectReason.connectionClosed ||
        code === 428 ||
        code === 515
      ) {
        console.log('Restart required. Reconnect in 3s...');
        await delay(3000);
      } else if (code === DisconnectReason.connectionReplaced || code === 440) {
        console.log('Session replaced. Cooling down 15s...');
        await delay(15000);
      } else if (code === 402 || code === 403 || code === 406) {
        console.log('Forbidden. Cooling down 30s...');
        await delay(30000);
      } else {
        const backoff = 5000 * state_session.attempts;
        console.log(`Reconnect in ${backoff / 1000}s`);
        await delay(backoff);
      }

      try {
        await connectToWhatsApp(folder);
      } catch (error) {
        console.log(chalk.redBright(`Reconnect gagal (${folder}): ${error?.message || error}`));
        logError(error, { plugin: 'connection.js', command: 'reconnect', folder });
      } finally {
        state_session.reconnecting = false;
      }
      return;
    }
  });

  return sock;
}

export { connectToWhatsApp, punyaIsi, hanyaKunciGrup };
