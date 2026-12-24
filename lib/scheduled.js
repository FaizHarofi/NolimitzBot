import moment from 'moment-timezone';
import path from 'path';
import schedule from 'node-schedule';
import fs from 'fs';
import mess from '../strings.js';
import config from '../config.js';
import { exec } from 'child_process';
import { readGroup } from './group.js';
import { getJadwalSholat } from './features.js';
import { syncAlarm } from './alarm.js';
import {
  logWithTime,
  convertTime,
  getTimeRemaining,
  logTracking,
  getCurrentDate,
  getCurrentTime,
  getGreeting,
  getHari,
} from './utils.js';
import { getJadwalTeks } from './participants.js';
import { isAccGroup } from './accGroups.js';
import { botAdalahAdmin, alasanGagalToggle } from './groupOpenClose.js';
import { logLine } from './errorLogger.js';

const STATUS_SCHEDULED = config.scheduled || false;

let lastCallTime = 0;

async function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForConnectionReady(sock, timeout = 15000) {
  return new Promise((resolve, reject) => {
    if (sock.user) return resolve();

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timeout: WA belum siap'));
    }, timeout);

    const handler = (update) => {
      if (update.connection === 'open') {
        cleanup();
        resolve();
      }
    };

    function cleanup() {
      clearTimeout(timer);
      sock.ev.off('connection.update', handler);
    }

    sock.ev.on('connection.update', handler);
  });
}
async function getGroupMetadataSafe(sock, groupId) {
  const now = Date.now();
  const elapsed = now - lastCallTime;

  if (elapsed < 1000) {
    await delay(1000 - elapsed);
  }

  lastCallTime = Date.now();

  try {
    logTracking(`scheduled.js - groupMetadata (${groupId})`);
    const metadata = await sock.groupMetadata(groupId);
    return metadata || null;
  } catch (err) {
    console.error('1: Gagal mengambil metadata grup:', groupId, '-', err.message || err);
    return null;
  }
}

let currentSock = null;

function jadwalkanUnik(jobName, pattern, fn) {
  schedule.scheduledJobs[jobName]?.cancel();
  return schedule.scheduleJob(jobName, pattern, fn);
}

let antreanUpdate = Promise.resolve();

function updateSocket(newSock) {
  if (!STATUS_SCHEDULED) {
    return console.log('Scheduled tasks are disabled in config, skipping updateSocket');
  }

  antreanUpdate = antreanUpdate
    .then(() => jalankanUpdateSocket(newSock))
    .catch((error) => {
      logWithTime('System', `Error in updateSocket: ${error.message}`);
      console.error('Error in updateSocket:', error);
    });
  return antreanUpdate;
}

async function jalankanUpdateSocket(newSock) {

  Object.keys(schedule.scheduledJobs).forEach((jobName) => {
    schedule.scheduledJobs[jobName].cancel();
  });

  currentSock = newSock;
  await rescheduleGroups(currentSock);

  syncAlarm(currentSock);
  await waktuSholat(currentSock);
  if (config.midnight_restart) {
    await restaringServer(currentSock);
  }

  jadwalkanUnik('refresh-jadwal-sholat', '5 0 * * *', () => {
    updateSocket(currentSock);
  });
}

async function rescheduleGroups(sock) {

  let schedules = {};
  try {
    const { getDb, safeJsonParse } = await import('./database.js');
    const db = getDb();
    const rows = db.prepare('SELECT * FROM participants').all();
    for (const row of rows) {
      schedules[row.id] = safeJsonParse(row.data, {});
    }
  } catch (err) {
    console.error('Gagal membaca data participants dari SQLite:', err.message);
    return;
  }

  for (const [groupId, groupData] of Object.entries(schedules)) {

    if (groupData.openTime) {
      logWithTime(
        'System',
        `Penjadwalan harian buka grup ${groupId} pada jam ${groupData.openTime}`,
      );

      const [openHour, openMinute] = groupData.openTime.split(':').map(Number);

      if (!isNaN(openHour) && !isNaN(openMinute)) {

        const timeInWIB = moment.tz({ hour: openHour, minute: openMinute }, 'Asia/Jakarta');

        if (timeInWIB.isValid()) {

          const serverTime = convertTime(`${openHour}:${openMinute}`);
          const [convertedHour, convertedMinute] = serverTime.split(':').map(Number);

          const jobName = `openTime-${serverTime}-${groupId}`;
          const schedulePattern = `${convertedMinute} ${convertedHour} * * *`;

          jadwalkanUnik(jobName, schedulePattern, () => {
            openGroup(sock, groupId, groupData.openTime).catch((err) =>
              logWithTime('Error', `Error menjalankan openGroup untuk grup ${groupId}: ${err.message}`),
            );
          });
        } else {
          console.error(`Waktu buka tidak valid untuk grup ${groupId}: ${groupData.openTime}`);
        }
      } else {
        console.error(`Format waktu buka tidak valid untuk grup ${groupId}: ${groupData.openTime}`);
      }
    }

    if (groupData.closeTime) {
      logWithTime(
        'System',
        `Penjadwalan closeTime untuk grup ${groupId} pada jam ${groupData.closeTime}`,
      );

      const [closeHour, closeMinute] = groupData.closeTime.split(':').map(Number);

      const serverTime = convertTime(`${closeHour}:${closeMinute}`);

      const [convertedHour, convertedMinute] = serverTime.split(':').map(Number);

      if (!isNaN(closeHour) && !isNaN(closeMinute)) {

        const timeInWIB = moment.tz({ hour: closeHour, minute: closeMinute }, 'Asia/Jakarta');

        if (timeInWIB.isValid()) {

          const jobName = `closeTime-${timeInWIB}-${groupId}`;
          const schedulePattern = `${convertedMinute} ${convertedHour} * * *`;
          jadwalkanUnik(jobName, schedulePattern, () => {
            closeGroup(sock, groupId, groupData.closeTime).catch((err) =>
              logWithTime('Error', `Error menjalankan closeGroup untuk grup ${groupId}: ${err.message}`),
            );
          });
        } else {
          console.error(`Waktu tutup tidak valid untuk grup ${groupId}: ${groupData.closeTime}`);
        }
      } else {
        console.error(
          `Format waktu tutup tidak valid untuk grup ${groupId}: ${groupData.closeTime}`,
        );
      }
    }
  }
}

const queue = [];
const notifTerkirim = new Set();

async function sendNotifWithDelay(sock, groupId, waktu) {
  queue.push({ sock, groupId, waktu });

  if (queue.length === 1) {
    while (queue.length > 0) {
      const { sock, groupId, waktu } = queue[0];
      await sendNotif(sock, groupId, waktu);
      queue.shift();
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
}

async function sendNotif(sock, groupId, waktu) {

  if (!isAccGroup(groupId)) return;

  const hariIni = moment.tz('Asia/Jakarta').format('YYYY-MM-DD');
  const kunciNotif = `${hariIni}|${waktu}|${groupId}`;
  if (notifTerkirim.has(kunciNotif)) {
    logWithTime('System', `sendNotif ${waktu} - ${groupId} dilewati (sudah terkirim hari ini)`);
    return;
  }
  for (const kunci of notifTerkirim) {
    if (!kunci.startsWith(hariIni)) notifTerkirim.delete(kunci);
  }
  notifTerkirim.add(kunciNotif);

  logWithTime('System', `sendNotif di jalankan ${waktu} - ${groupId}`);
  try {

    try {
      await waitForConnectionReady(sock);
    } catch (err) {
      console.log('WA belum siap:', err.message);
      return;
    }

    if (waktu == 'sahur') {
      const arr = [
        `🕰️ _Saatnya sahur!_\n\n🍚 Yuk, makan sahur agar tetap berenergi sepanjang hari. Jangan lupa minum air yang cukup! 💧`,
        `📢 _Pengingat Sahur:_\n\n🌅 Waktu sahur sudah masuk di tiba. Ayo persiapkan makanan sehat dan jangan lupa berdoa sebelum makan. 🤲`,
        `✨ _Berkah sahur telah datang!_\n\n🥣 Makan sahur itu sunnah dan penuh berkah. Yuk, jangan sampai terlewat! Semoga puasamu lancar hari ini. 😊`,
        `🍽️ _Waktunya sahur!_\n\nJangan lupa bangun dan makan sahur, karena Rasulullah menganjurkannya sebagai sumber keberkahan. 🌟`,
      ];
      const randomMessage = arr[Math.floor(Math.random() * arr.length)];
      const result = await sock.sendMessage(groupId, { text: randomMessage });

      const audioDir = path.join(process.cwd(), 'database', 'audio');
      const filePath = [path.join(audioDir, 'sahur.opus'), path.join(audioDir, 'sahur.m4a')].find(
        (file) => fs.existsSync(file),
      ) || path.join(audioDir, 'sahur.opus');
      try {

        const audioBuffer = fs.readFileSync(filePath);

        await sock.sendMessage(
          groupId,
          {
            audio: audioBuffer,
            mimetype: 'audio/mp4',
          },
          { quoted: result },
        );
      } catch (err) {
        console.error('Error reading file:', err);
      }
      return;
    }

    const arr = [
      `🕌 _Waktu ${waktu} telah tiba di wilayah Jakarta dan sekitarnya._\n\n_Mari bersiap mengambil 💧 air wudu dan melaksanakan ibadah sholat. 🤲 Semoga Allah menerima amal ibadah kita._`,
      `🕋 Waktu ${waktu} sudah masuk di Jakarta dan sekitarnya.\n💧 Yuk, ambil air wudu dan laksanakan sholat.\n✨ Jangan lupa, sholat tepat waktu itu berkah! 😊`,
      `🌅 _Saatnya menunaikan sholat ${waktu} untuk wilayah Jakarta dan sekitarnya._\n\n💧 Ambil wudu dan laksanakan dengan khusyuk. Semoga hari kita diberkahi! 🤲`,
      `📢 _Pengingat waktu sholat:_\n\n🕌 _Waktu ${waktu} telah tiba di Jakarta dan sekitarnya._\n💧 Ayo ambil air wudu dan tunaikan kewajiban kita!`,
      `✨ _Waktunya untuk mendekatkan diri kepada Allah._\n\n🕌 _Sholat ${waktu} telah tiba di Jakarta dan sekitarnya._\n💧 Mari bersiap dengan mengambil wudu. Semoga keberkahan menyertai kita semua.`,
    ];

    const randomMessage = arr[Math.floor(Math.random() * arr.length)];

    const result = await sock.sendMessage(groupId, { text: randomMessage });

    const azanAudioUrl =
      waktu === 'subuh'
        ? 'https://api.autoresbot.com/mp3/azan-subuh.m4a'
        : 'https://api.autoresbot.com/mp3/azan-umum.m4a';

    await sock.sendMessage(
      groupId,
      {
        audio: { url: azanAudioUrl },
        mimetype: 'audio/mp4',
      },
      { quoted: result },
    );

    logWithTime('System', `Berhasil Mengirim waktu sholat untuk grub ${groupId}`);
  } catch (error) {
    logWithTime('System', `Gagal mengirimkan notif sholat di grup ${groupId}: ${error.message}`);
    console.error(`Gagal mengirimkan notif sholat di grup ${groupId}: ${error.message}`);
  }
}

async function waktuSholat(sock) {
  try {

    const dataSholat = await getJadwalSholat();
    const dataGroupSettings = await readGroup();
    if (!dataGroupSettings) {
      return false;
    }

    const groupIds = Object.keys(dataGroupSettings).filter(
      (groupId) => dataGroupSettings[groupId]?.fitur?.waktusholat,
    );
    if (groupIds.length === 0) {
      return false;
    }

    for (const [waktu, jam] of Object.entries(dataSholat)) {
      const [hour, minute] = jam.split(':').map(Number);
      if (isNaN(hour) || isNaN(minute)) {
        console.error(`Format waktu sholat tidak valid untuk ${waktu}: ${jam}`);
        continue;
      }

      for (const groupId of groupIds) {
        const jobName = `jadwalsholat-${waktu}-${groupId}`;

        const schedulePattern = `${minute} ${hour} * * *`;

        jadwalkanUnik(jobName, schedulePattern, async () => {
          await sendNotifWithDelay(sock, groupId, waktu);
          console.log(`🔔 Notifikasi ${waktu} dikirim ke ${groupId} pada ${hour}:${minute} WIB`);
        });
      }
    }
  } catch (error) {
    logWithTime('System', `Error in waktuSholat: ${error.message}`);
    console.error('Error in waktuSholat:', error.message);
  }
}

async function restaringServer(sock) {
  try {
    logWithTime('System', 'Menyiapkan penjadwalan restaring pada jam 12 malam');

    const jobName = `restaring-server`;
    jadwalkanUnik(jobName, '0 0 * * *', async () => {
      try {
        logWithTime('System', 'Restarting system otomatis ...');
        await restaringAction();
      } catch (error) {
        logWithTime('System', `Error during restart: ${error.message}`);
        console.error('Error during restart:', error);
      }
    });

    logWithTime('System', 'Penjadwalan restaring berhasil diatur');
  } catch (error) {
    logWithTime('System', `Error in restaring:: ${error.message}`);
    console.error('Error in restaring:', error.message);
  }
}

function teksJadwal(groupId, property, bawaan, metadata) {
  const teks = getJadwalTeks(groupId, property);
  if (!teks) return bawaan;

  const pengganti = {
    '@group': metadata?.subject || '',
    '@desc': metadata?.desc || '',
    '@size': metadata?.size ?? '',
    '@date': getCurrentDate(),
    '@day': getHari(),
    '@time': getCurrentTime(),
    '@greeting': getGreeting(),
  };

  let hasil = teks;
  for (const [kunci, nilai] of Object.entries(pengganti)) {
    hasil = hasil.replace(new RegExp(kunci, 'gi'), nilai);
  }
  return hasil;
}

async function jalankanJadwalGrup(sockJadwal, groupId, aksi, jam) {
  const label = aksi === 'close' ? 'menutup' : 'membuka';
  const tag = `[JADWAL ${aksi === 'close' ? 'TUTUP' : 'BUKA'} ${jam} WIB] ${groupId}`;

  const catat = (pesan) => {
    console.log(`${tag} ${pesan}`);
    logLine('jadwal-grup.log', `${tag} ${pesan}`);
  };

  if (!isAccGroup(groupId)) {
    catat('DILEWATI: grup belum di-.acc owner (bot diam di grup yang belum di-acc)');
    return;
  }

  let metadata = null;
  let galat = null;
  for (let percobaan = 1; percobaan <= 3; percobaan++) {
    const s = currentSock || sockJadwal;
    try {
      if (s?.sessionReady && !s.sessionReady()) throw new Error('bot belum terhubung ke WhatsApp');
      metadata = await getGroupMetadataSafe(s, groupId);
      if (metadata) break;
      galat = new Error('data grup tidak bisa diambil (bot mungkin sudah keluar dari grup)');
    } catch (error) {
      galat = error;
    }
    catat(`percobaan ${percobaan}/3 gagal: ${galat?.message}`);
    if (percobaan < 3) await delay(15000);
  }

  const sock = currentSock || sockJadwal;

  if (!metadata) {
    catat(`GAGAL ${label} grup: ${alasanGagalToggle(galat)}`);
    return;
  }

  if (botAdalahAdmin(sock, metadata) === false) {
    catat(`GAGAL ${label} grup: bot belum menjadi admin`);
    await sock
      .sendMessage(groupId, {
        text:
          `⚠️ _Jadwal ${label} grup otomatis (${jam} WIB) tidak bisa dijalankan._\n\n` +
          `_Alasan: bot belum menjadi *admin* grup._\n` +
          `_Jadikan bot admin agar grup bisa ${aksi === 'close' ? 'ditutup' : 'dibuka'} otomatis._`,
      })
      .catch(() => {});
    return;
  }

  try {
    await sock.groupSettingUpdate(groupId, aksi === 'close' ? 'announcement' : 'not_announcement');
  } catch (error) {
    const alasan = alasanGagalToggle(error);
    catat(`GAGAL ${label} grup: ${alasan} | asli: ${error?.message || error}`);
    console.error(`${tag} gagal:`, error);
    await sock
      .sendMessage(groupId, {
        text: `⚠️ _Gagal ${label} grup otomatis (${jam} WIB)._\n\n_Alasan: ${alasan}_`,
      })
      .catch(() => {});
    return;
  }

  catat(`BERHASIL ${label} grup`);
  const [property, bawaan] =
    aksi === 'close' ? ['closeText', mess.action.grub_close] : ['openText', mess.action.grub_open];
  await sock
    .sendMessage(groupId, { text: teksJadwal(groupId, property, bawaan, metadata) })
    .catch((error) => catat(`grup sudah di-${aksi}, tapi pesan pengumuman gagal terkirim: ${error.message}`));
}

const closeGroup = (sock, groupId, jam) => jalankanJadwalGrup(sock, groupId, 'close', jam);
const openGroup = (sock, groupId, jam) => jalankanJadwalGrup(sock, groupId, 'open', jam);

async function restaringAction() {
  try {
    exec(`node index`);
  } catch (error) {
    console.error('Terjadi kesalahan:', error);
    logWithTime('System', 'Kesalahan saat restart otomatis');
  }
}

export { updateSocket, rescheduleGroups, waktuSholat };
