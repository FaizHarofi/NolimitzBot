import {
  checkMessage,
  getWelcomeMedia,
  getLeftMedia,
  getAutoDelete,
} from './participants.js';
import fs from 'fs';
import path from 'path';
const ApiAutoresbot = await import('api-autoresbot').then((mod) => mod.default || mod);
import axios from 'axios';
import config from '../config.js';
import {
  logWithTime,
  getCurrentDate,
  sendMessageWithMentionNotQuoted,
  sendImagesWithMentionNotQuoted,
  sendVideoWithMentionNotQuoted,
  getCurrentTime,
  getGreeting,
  getHari,
  logTracking,
  getSenderType,
} from './utils.js';
import { getGroupMetadata, getProfilePictureUrl } from './cache.js';
import { findGroup } from './group.js';
import { updateUser, findUser } from './users.js';

const ENDPOINT_WELCOME = {
  default: '/api/maker/welcome',
  1: '/api/maker/welcome1',
  2: '/api/maker/welcome2',
  3: '/api/maker/welcome3',
  4: '/api/maker/welcome4',
  5: '/api/maker/welcome5',
  6: '/api/maker/welcome6',
  7: '/api/maker/welcome7',
};

const ENDPOINT_LEFT = {
  default: '/api/maker/goodbye',
};

async function getWelcomeBuffer(api, type, options, endpoints = ENDPOINT_WELCOME) {
  const url = 'https://api.autoresbot.com';
  const endpoint = endpoints[type];
  if (!endpoint) {
    console.warn(`[WELCOME] Template "${type}" tidak dikenal (pilihan: ${Object.keys(endpoints).join(', ')}, text, media)`);
    return null;
  }

  try {
    const response = await axios.post(`${url}${endpoint}`, options, {
      responseType: 'arraybuffer',
      timeout: 30000,
    });
    return Buffer.from(response.data);
  } catch (error) {

    let alasan = error.message;
    if (error.response?.data) {
      try {
        const body = Buffer.from(error.response.data).toString();
        try {
          alasan = JSON.parse(body).message || body;
        } catch {
          alasan = body.slice(0, 300);
        }
      } catch {}
    }
    console.error(
      `[WELCOME] Gagal membuat gambar template "${type}" (${endpoint}) ` +
        `status=${error.response?.status || '-'}: ${alasan}`,
    );
    return null;
  }
}

async function handleDetectBlackList(sock, remoteJid, senderLid) {
  try {
    const statusJid = getSenderType(senderLid);

    const dataGroupSettings = await findGroup(remoteJid);
    if (!dataGroupSettings) return true;

    const { fitur } = dataGroupSettings;
    if (!fitur.detectblacklist && !fitur.detectblacklist2) return true;

    const user = await findUser(senderLid);
    if (!user) return true;

    const [docId, userData] = user;

    if (userData.status === 'blacklist') {
      if (fitur.detectblacklist) {
        const warningMessage = `⚠️ _Peringatan Blacklist_\n\n@${
          senderLid.split('@')[0]
        } telah di blacklist.`;
        logTracking(`Participant Update - Peringatan Blacklist (${senderLid})`);
        await sendMessageWithMentionNotQuoted(sock, remoteJid, warningMessage, statusJid);
      }

      if (fitur.detectblacklist2) {
        logTracking(`Participant Update - Peringatan Blacklist2 di kick (${senderLid})`);
        await sock.groupParticipantsUpdate(remoteJid, [senderLid], 'remove');
        return false;
      }
    }
    return true;
  } catch (error) {
    console.error('Error handling blacklist detection:', error);
    return true;
  }
}

async function handleActiveFeatures(sock, messageInfo, settingGroups) {
  const { id, action, participants, store, author } = messageInfo;

  if (!id || !action || !participants || participants.length === 0) {
    console.error('Invalid message information provided');
    return;
  }

  const { promote = false, demote = false, welcome = false, left = false } = settingGroups;

  const participant = participants[0];
  const targetNumber = participant?.phoneNumber || participant?.id || participant;
  const cleanNumber = typeof targetNumber === 'string' ? targetNumber.split('@')[0] : 'unknown';
  const targetMention = `@${cleanNumber}`;

  const actorNumber = typeof author === 'string' ? author.split('@')[0].split(':')[0] : '';
  const actorMention = actorNumber ? `@${actorNumber}` : '';

  const api = new ApiAutoresbot(config.APIKEY);
  const statusJid = getSenderType(targetNumber);

  const isBlacklist = await handleDetectBlackList(sock, id, targetNumber);
  if (!isBlacklist) return false;

  const actions = {
    promote: promote,
    demote: demote,
    remove: left,
    add: welcome,
  };

  if (!actions[action]) {
    logWithTime('SYSTEM', `Fitur ${action} tidak aktif`);
    return;
  }

  const TEKS_BAWAAN = {
    add: 'Selamat datang @name di grup @group',
    remove: 'Selamat tinggal @name',
    promote: 'Selamat @name, kamu sekarang admin grup ini',
    demote: '@name bukan lagi admin grup ini',
  };

  const result = (await checkMessage(id, action)) || TEKS_BAWAAN[action];
  if (!result) return;

  let typeWelcome;
  const templatewelcome = await checkMessage(id, 'templatewelcome');
  typeWelcome = templatewelcome || config.typewelcome;

  const groupMetadata = await getGroupMetadata(sock, id);
  if (!groupMetadata) {
    console.error('Failed to fetch group metadata');
    return;
  }

  const ppUser = await getProfilePictureUrl(sock, targetNumber);
  const ppGroup = await getProfilePictureUrl(sock, id);
  const contact = store.contacts[targetNumber];

  const pushName =
    contact?.verifiedName ||
    contact?.notify ||
    (typeof targetNumber === 'string' ? cleanNumber : 'Unknown');

  const { subject, desc, size } = groupMetadata;
  const date = getCurrentDate();
  const time = getCurrentTime();
  const greeting = getGreeting();
  const day = getHari();

  const replacements = {
    '@name': targetMention,
    '@date': date,
    '@day': day,
    '@desc': desc,
    '@group': subject,
    '@greeting': greeting,
    '@size': size,
    '@time': time,

    '@actor': actorMention,
  };

  const templateMemuatActor = /@actor/i.test(result);

  let customizedMessage = result;
  for (const [key, value] of Object.entries(replacements)) {
    const regex = new RegExp(key.replace(/@/, '@'), 'gi');
    customizedMessage = customizedMessage.replace(regex, value);
  }

  if (['promote', 'demote'].includes(action) && actorMention && !templateMemuatActor) {
    const labelAksi = action === 'promote' ? 'Dipromote oleh' : 'Didemote oleh';
    customizedMessage += `\n\n👤 _${labelAksi}:_ ${actorMention}`;
  }

  const jadwalkanHapus = (hasilKirim, detik) => {
    if (!detik || !hasilKirim?.key) return;

    setTimeout(async () => {
      try {
        await sock.sendMessage(id, { delete: hasilKirim.key });
      } catch (error) {
        console.warn(`[AUTODEL] Gagal menghapus sapaan di ${id}: ${error?.message || error}`);
      }
    }, detik * 1000).unref?.();
  };

  const kirimSapaan = async (mode, mediaTersimpan, endpoints, labelLog, autoDelDetik = 0) => {
    if (mode === 'text') {
      logTracking(`Participant Update - Send text ke (${id})`);
      const hasil = await sendMessageWithMentionNotQuoted(sock, id, customizedMessage, statusJid);
      jadwalkanHapus(hasil, autoDelDetik);
      return;
    }

    if (mode === 'media') {
      const media = mediaTersimpan;
      const filePath = media ? path.join(process.cwd(), 'database', 'media', media.file) : null;

      if (filePath && fs.existsSync(filePath)) {
        const buffer = fs.readFileSync(filePath);
        logTracking(`Participant Update - Send ${media.tipe} ke (${id})`);

        try {
          const hasil =
            media.tipe === 'video'
              ? await sendVideoWithMentionNotQuoted(
                  sock,
                  id,
                  buffer,
                  customizedMessage,
                  statusJid,

                  true,
                )
              : await sendImagesWithMentionNotQuoted(sock, id, buffer, customizedMessage, statusJid);

          jadwalkanHapus(hasil, autoDelDetik);
          return;
        } catch (error) {

          console.warn(
            `[${labelLog}] Gagal kirim ${media.gif ? 'GIF' : media.tipe} di ${id}, dikirim sebagai teks: ${error?.message || error}`,
          );
        }

        const hasilTeks = await sendMessageWithMentionNotQuoted(sock, id, customizedMessage, statusJid);
        jadwalkanHapus(hasilTeks, autoDelDetik);
        return;
      }

      console.warn(`[${labelLog}] File media grup ${id} tidak ditemukan, dikirim sebagai teks`);
      const hasilTeks = await sendMessageWithMentionNotQuoted(sock, id, customizedMessage, statusJid);
      jadwalkanHapus(hasilTeks, autoDelDetik);
      return;
    }

    const buffer = await getWelcomeBuffer(
      api,
      mode,
      {

        pp: ppUser,
        name: pushName || cleanNumber || 'Member',
        gcname: subject || 'Grup',
        member: size,
        ppgc: ppGroup,
        desk: (typeof desc === 'string' && desc.trim()) || '-',
        bg: config.bgwelcome2 || 'https://api.autoresbot.com/api/maker/bg-default',
      },
      endpoints,
    );

    if (buffer) {
      logTracking(`Participant Update - Send Image ke (${id})`);
      const hasil = await sendImagesWithMentionNotQuoted(
        sock,
        id,
        buffer,
        customizedMessage,
        statusJid,
      );
      jadwalkanHapus(hasil, autoDelDetik);
      return;
    }

    console.warn(`[${labelLog}] Gambar gagal dibuat (mode: ${mode}), dikirim sebagai teks`);
    const hasilCadangan = await sendMessageWithMentionNotQuoted(
      sock,
      id,
      customizedMessage,
      statusJid,
    );
    jadwalkanHapus(hasilCadangan, autoDelDetik);
  };

  if (['promote', 'demote'].includes(action)) {
    if (actions[action]) {
      logTracking(`Participant Update - Send text ke (${id})`);
      await sendMessageWithMentionNotQuoted(sock, id, customizedMessage, statusJid);
    }
    return;
  }

  if (action === 'remove' && actions.remove) {
    const templateleft = await checkMessage(id, 'templateleft');
    await kirimSapaan(
      templateleft || 'text',
      getLeftMedia(id),
      ENDPOINT_LEFT,
      'LEFT',
      getAutoDelete(id, 'left'),
    );
    return;
  }

  if (action === 'add' && welcome) {
    if (typeWelcome === 'random') {
      const randomTypes = ['default', '1', '2', '3', '4', '5', '6', 'text'];
      typeWelcome = randomTypes[Math.floor(Math.random() * randomTypes.length)];
    }

    await kirimSapaan(
      typeWelcome,
      getWelcomeMedia(id),
      ENDPOINT_WELCOME,
      'WELCOME',
      getAutoDelete(id, 'welcome'),
    );
  }
}

export { handleActiveFeatures };
