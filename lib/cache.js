import { logTracking } from './utils.js';

let groupCache = {};
let profilePictureCache = {};
let groupFetchCache = {};
const groupTimeout = {};
const sessions = new Map();

const DEFAULT_PROFILE_PICTURE_URL = 'https://api.autoresbot.com/api/maker/pp-default';
const CACHE_TIME = 60;
const CACHE_METADATA = CACHE_TIME * 60000;

const metadataInflight = new Map();

const metadataGagal = new Map();
const JEDA_GAGAL_METADATA = 60 * 1000;

const logGagalTerakhir = new Map();
const JEDA_LOG_GAGAL = 5 * 60 * 1000;

function logGagalMetadata(remoteJid, err) {
  const now = Date.now();
  const terakhir = logGagalTerakhir.get(remoteJid) ?? 0;
  if (now - terakhir < JEDA_LOG_GAGAL) return;

  logGagalTerakhir.set(remoteJid, now);
  console.error(
    `Gagal mengambil metadata grup ${remoteJid}: ${err?.message || err}` +
      ` (dicoba lagi setelah ${JEDA_GAGAL_METADATA / 1000} detik)`,
  );
}
const CACHE_groupFetch = CACHE_TIME * 60000;

const getGroupMetadata = async (sock, remoteJid) => {

  if (remoteJid.endsWith('@status.broadcast') || remoteJid.endsWith('@broadcast')) {
    console.warn(`Lewati pengambilan metadata untuk broadcast: ${remoteJid}`);
    return null;
  }

  if (groupCache[remoteJid]) return groupCache[remoteJid];

  const gagalSampai = metadataGagal.get(remoteJid);
  if (gagalSampai && Date.now() < gagalSampai) return null;

  const sedangJalan = metadataInflight.get(remoteJid);
  if (sedangJalan) return sedangJalan;

  const permintaan = (async () => {
    try {
      logTracking(`Cache.js - groupMetadata1 (${remoteJid})`);
      const metadata = await sock.groupMetadata(remoteJid);

      groupCache[remoteJid] = { ...metadata, last_update: Date.now() };
      setTimeout(() => delete groupCache[remoteJid], CACHE_METADATA);
      metadataGagal.delete(remoteJid);

      return groupCache[remoteJid];
    } catch (err) {
      metadataGagal.set(remoteJid, Date.now() + JEDA_GAGAL_METADATA);
      logGagalMetadata(remoteJid, err);
      return null;
    } finally {
      metadataInflight.delete(remoteJid);
    }
  })();

  metadataInflight.set(remoteJid, permintaan);
  return permintaan;
};

const PROFILE_CACHE_TTL = 15 * 60 * 1000;

const getProfilePictureUrl = async (sock, sender) => {
  const now = Date.now();

  const cached = profilePictureCache[sender];
  if (cached && cached.expireAt > now) {
    return cached.url;
  }

  try {
    const url = await Promise.race([
      sock.profilePictureUrl(sender, 'image'),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Profile picture timeout')), 10000),
      ),
    ]);

    profilePictureCache[sender] = {
      url: url || DEFAULT_PROFILE_PICTURE_URL,
      expireAt: now + PROFILE_CACHE_TTL,
    };

    return profilePictureCache[sender].url;
  } catch (error) {
    console.error(`Gagal mengambil foto profil ${sender}:`, error.message);

    profilePictureCache[sender] = {
      url: DEFAULT_PROFILE_PICTURE_URL,
      expireAt: now + PROFILE_CACHE_TTL,
    };

    return DEFAULT_PROFILE_PICTURE_URL;
  }
};

const groupFetchAllParticipating = async (sock) => {

  if (!groupFetchCache['global']) {
    try {

      const data = await sock.groupFetchAllParticipating();

      groupFetchCache['global'] = data;

      setTimeout(() => {
        delete groupFetchCache['global'];
      }, CACHE_groupFetch);
    } catch (error) {
      console.error('Error fetching group participation:', error.message);
      return false;
    }
  }
  return groupFetchCache['global'];
};

const clearGroupCache = (remoteJid) => {
  if (groupCache[remoteJid]) {
    delete groupCache[remoteJid];
  }
};

const nomorDari = (nilai) => {
  if (typeof nilai !== 'string' || !nilai) return null;
  const depan = nilai.split('@')[0].split(':')[0];
  return depan || null;
};

const pesertaCocok = (gp, targetNumber) =>
  [gp.id, gp.jid, gp.lid, gp.phoneNumber].some((nilai) => nomorDari(nilai) === targetNumber);

const pesertaAdalahAdmin = (participants, ...identitas) => {
  const target = identitas.map(nomorDari).filter(Boolean);
  if (!target.length) return false;
  return (participants || []).some(
    (gp) => gp?.admin && target.some((nomor) => pesertaCocok(gp, nomor)),
  );
};

const jidPesertaGrup = (participants, identitas) => {
  const target = nomorDari(identitas);
  if (!target) return null;
  const gp = (participants || []).find((p) => p && pesertaCocok(p, target));
  if (!gp) return null;
  return gp.id || gp.jid || gp.lid || gp.phoneNumber || null;
};

const updateParticipant = async (sock, remoteJid, participants, action = 'add') => {

  const group = await getGroupMetadata(sock, remoteJid);
  if (!group) return;

  let cacheBasi = false;

  participants.forEach((p) => {

    let number = p.id || p.phoneNumber || p;

    let jid;
    if (typeof number === 'string' && number.includes('@')) {
      jid = number;
    } else {
      jid = `${number}@s.whatsapp.net`;
    }

    const targetNumber = nomorDari(jid);
    if (!targetNumber) return;

    const index = group.participants.findIndex((gp) => pesertaCocok(gp, targetNumber));

    if (action === 'add') {
      if (index === -1) {

        group.participants.push({
          id: jid,
          admin: null,
          ...(jid.endsWith('@s.whatsapp.net') ? { phoneNumber: jid } : {}),
        });
      }
    } else if (action === 'remove') {
      if (index !== -1) {
        group.participants.splice(index, 1);
      }
    } else if (action === 'promote' || action === 'demote') {
      if (index !== -1) {
        group.participants[index].admin = action === 'promote' ? 'admin' : null;
      } else {

        cacheBasi = true;
      }
    }
  });

  group.size = group.participants.length;
  group.last_update = Date.now();

  groupCache[remoteJid] = group;

  if (cacheBasi) clearGroupCache(remoteJid);
};

const findParticipantLatest = (number) => {

  if (typeof number !== 'string') return null;

  const targetNumber = (number.match(/^\d+/) || [])[0];
  if (!targetNumber) return null;

  let latestGroup = null;
  let latestTime = 0;

  for (const groupId in groupCache) {
    const group = groupCache[groupId];

    const participant = group.participants?.find((p) => {

      if (typeof p?.id !== 'string') return false;
      const pNumber = (p.id.match(/^\d+/) || [])[0];
      return pNumber === targetNumber;
    });

    if (participant && group.last_update > latestTime) {
      latestGroup = {
        groupId: group.id,
        subject: group.subject,
        last_update: group.last_update,
        participant,
        total_participants: group.size,
      };
      latestTime = group.last_update;
    }
  }

  return latestGroup;
};

export {
  getGroupMetadata,
  pesertaAdalahAdmin,
  jidPesertaGrup,
  nomorDari,
  getProfilePictureUrl,
  groupFetchAllParticipating,
  clearGroupCache,
  updateParticipant,
  findParticipantLatest,
  sessions,
};
