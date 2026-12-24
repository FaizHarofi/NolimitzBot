import config from '../config.js';
import { isQuotedMessage, getMessageType, getSenderType, bukaEphemeral } from './utils.js';
import { logLine } from './errorLogger.js';
import chalk from 'chalk';
import { jejakAktif } from './trace.js';
import { getContentType } from 'baileys';

function stripCommandToken(raw, prefixWithSpace) {
  let rest = (raw || '').replace(/^\s+/, '');
  if (prefixWithSpace) {

    rest = rest.slice(prefixWithSpace.length).replace(/^\s+/, '');
  }

  rest = rest.replace(/^\S+/, '');

  return rest.trim();
}

function unwrapMessage(msg) {
  let inner = msg;
  for (let i = 0; i < 5 && inner; i++) {
    const wrapper =
      inner.ephemeralMessage ||
      inner.viewOnceMessage ||
      inner.viewOnceMessageV2 ||
      inner.viewOnceMessageV2Extension ||
      inner.documentWithCaptionMessage ||
      inner.editedMessage;
    if (!wrapper?.message) break;
    inner = wrapper.message;
  }
  return inner;
}

function detectForwarded(msg) {
  const inner = unwrapMessage(msg);
  if (!inner) return false;

  const type = getContentType(inner);
  const contexts = [inner?.[type]?.contextInfo, inner?.contextInfo].filter(Boolean);

  return contexts.some(
    (ctx) =>
      ctx.isForwarded === true ||
      Number(ctx.forwardingScore) > 0 ||
      Boolean(ctx.forwardedNewsletterMessageInfo),
  );
}

function cariJejakForward(obj, path = 'message', hasil = [], depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 8) return hasil;
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'isForwarded' || k === 'forwardingScore' || k === 'forwardedNewsletterMessageInfo') {
      hasil.push(`${path}.${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`);
    }
    if (v && typeof v === 'object' && !Buffer.isBuffer(v) && !(v instanceof Uint8Array)) {
      cariJejakForward(v, `${path}.${k}`, hasil, depth + 1);
    }
  }
  return hasil;
}

const MAKS_UMUR_PESAN_DETIK = 10 * 60;

const TOLERANSI_JAM_DEPAN_DETIK = 5 * 60;

let logSkewTerakhir = 0;
const JEDA_LOG_SKEW = 10 * 60 * 1000;

const DEBUG_ANTIFORWARD = process.env.DEBUG_ANTIFORWARD === '1';

function catatPesan(label, alasan, detail = {}) {
  const info = Object.entries(detail)
    .map(([k, v]) => `${k}: ${v ?? '-'}`)
    .join(' | ');
  const baris = `${label} ${alasan}${info ? ` | ${info}` : ''}`;

  if (jejakAktif()) console.log(chalk.yellow(baris));
  try {
    logLine('pesan-dilewati.log', baris);
  } catch {

  }
}

function lewatiPesan(alasan, detail = {}) {
  catatPesan('[PESAN DILEWATI]', alasan, detail);
}

function bacaTimestamp(raw) {
  if (raw == null) return null;
  if (raw instanceof Date) return Math.floor(raw.getTime() / 1000);
  if (typeof raw === 'bigint') return Number(raw);

  if (typeof raw === 'object') {
    if (typeof raw.toNumber === 'function') {
      const n = Number(raw.toNumber());
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    if (typeof raw.low === 'number') {

      const n = (raw.high || 0) * 4294967296 + (raw.low >>> 0);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    return null;
  }

  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function pilihanMenu(isi) {
  const selectedRowId =
    isi?.listResponseMessage?.singleSelectReply?.selectedRowId ??
    isi?.singleSelectReply?.selectedRowId;
  if (typeof selectedRowId === 'string' && selectedRowId) return selectedRowId;

  const paramsJson = isi?.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (typeof paramsJson !== 'string') return '';
  try {
    const id = JSON.parse(paramsJson)?.id;
    return typeof id === 'string' ? id : '';
  } catch {

    return '';
  }
}

function serializeMessage(m, sock) {
  try {
    if (!m || !m.messages || !m.messages[0]) return null;

    if (m.type === 'append') return null;

    const message = m.messages[0];
    const key = message.key || {};
    const jejak = { id: key.id || '-', chat: key.remoteJid || '-', tipe: m?.type || '-' };

    const timestamp = bacaTimestamp(message.messageTimestamp);
    const now = Math.floor(Date.now() / 1000);

    if (timestamp === null) {

      catatPesan('[WAKTU PESAN]', 'Timestamp tidak terbaca - pesan tetap diproses', jejak);
    } else {
      const umur = now - timestamp;

      if (umur < -TOLERANSI_JAM_DEPAN_DETIK) {

        if (Date.now() - logSkewTerakhir > JEDA_LOG_SKEW) {
          logSkewTerakhir = Date.now();

          console.log(
            chalk.yellow(
              `[JAM SERVER] Jam komputer/VPS tertinggal ~${Math.abs(umur)} detik dari WhatsApp. ` +
                `Sinkronkan jam (NTP) supaya penyaringan pesan tetap akurat.`,
            ),
          );
        }
      } else if (umur > MAKS_UMUR_PESAN_DETIK) {
        lewatiPesan(`Pesan terlalu lama (${umur} detik, batas ${MAKS_UMUR_PESAN_DETIK} detik)`, {
          ...jejak,
          kemungkinan: 'antrean lama saat bot baru nyala / jam server kedepan',
        });
        return null;
      }
    }

    let remoteJid = key.remoteJid || key.remoteJidAlt || '';
    const fromMe = key.fromMe || false;
    const id = key.id || '';
    const participant = key.participantAlt || key.participant || message.participant || '';
    const participant2 = key.participant || message.participant || '';
    const pushName = message.pushName || '';

    const isGroup = remoteJid.endsWith('@g.us');
    const isBroadcast = remoteJid.endsWith('status@broadcast');

    if (!isGroup && remoteJid.endsWith('@lid') && key.remoteJidAlt?.endsWith('@s.whatsapp.net')) {
      remoteJid = key.remoteJidAlt;
    }

    let sender = isGroup ? participant : remoteJid;

    const pickLid = (...jids) => jids.find((j) => typeof j === 'string' && j.endsWith('@lid'));
    let senderLid = isGroup
      ? pickLid(key.participant, key.participantAlt, message.participant) || participant2
      : pickLid(key.remoteJid, key.remoteJidAlt) || key.remoteJidAlt || remoteJid;
    const senderType = getSenderType(sender);

    const isQuoted = isQuotedMessage(message);
    const isDeleted = message?.message?.protocolMessage?.type === 0;

    const isEdited =
      message?.message?.protocolMessage?.editedMessage?.extendedTextMessage?.text ||
      message?.message?.protocolMessage?.editedMessage?.conversation ||
      message?.message?.editedMessage ||
      null;

    let objisEdited = {};
    if (isEdited) {
      objisEdited = {
        status: true,
        id: message?.message?.protocolMessage?.key?.id || null,
        text: isEdited,
      };
    }

    const isForwarded = detectForwarded(message.message);

    if (isGroup && DEBUG_ANTIFORWARD) {
      const jejak = cariJejakForward(message.message);
      if (jejak.length || isForwarded) {
        const inner = unwrapMessage(message.message);
        console.log(
          chalk.magenta('[ANTIFORWARD][serialize]'),
          `id=${id} grup=${remoteJid} isForwarded=${isForwarded}`,
          `contentType=${inner ? getContentType(inner) : '-'}`,
          `keys=${Object.keys(inner || {}).join(',')}`,
          `jejak=${jejak.join(' | ') || '-'}`,
        );
      }
    }

    const kunciPesan = [
      ...Object.keys(message?.message || {}),
      ...Object.keys(bukaEphemeral(message?.message) || {}),
    ];
    const kunciBot = kunciPesan.find((k) =>
      ['templateMessage', 'interactiveMessage', 'buttonsMessage'].includes(k),
    );
    let alasanBot = null;
    if (id?.startsWith('BAE5') && id.length === 16) alasanBot = `ID pesan ${id} (pola Baileys lama BAE5/16)`;
    else if (id?.startsWith('3EB0') && id.length === 12) alasanBot = `ID pesan ${id} (pola Baileys lama 3EB0/12)`;
    else if (kunciBot) alasanBot = `jenis pesan ${kunciBot} (hanya bisa dikirim bot)`;
    const isBot = Boolean(alasanBot) && !fromMe;

    const tipeMentionStatus = (proto) => proto?.type === 25 || proto?.type === 'STATUS_MENTION_MESSAGE';
    const antitagsw =
      isGroup &&
      Boolean(
        message?.message?.groupStatusMentionMessage ||
        message?.message?.groupStatusMentionMessageV2 ||
        tipeMentionStatus(message?.message?.protocolMessage),
      );

    let isTagSwGc = false;

    if (isBroadcast && !antitagsw) {
      console.log('Broadcast message detected, ignoring.');

      return null;
    }

    let content = '';
    let messageType = '';
    let isTagMeta = false;
    let isiPesan = message.message || {};

    if (message.message) {

      isiPesan = unwrapMessage(message.message) || message.message;
      const rawMessageType = getContentType(isiPesan);
      isTagMeta = rawMessageType === 'botInvokeMessage';

      isTagSwGc = Boolean(
        rawMessageType === 'groupStatusMessageV2' ||
        message?.message?.groupStatusMessageV2 ||
        (message?.key?.remoteJid?.endsWith('@g.us') && message?.message?.groupStatusMessageV2),
      );

      messageType = rawMessageType || Object.keys(message.message)[0];

      const isiLuar = bukaEphemeral(message.message) || message.message;
      if (
        isiLuar.viewOnceMessage ||
        isiLuar.viewOnceMessageV2 ||
        isiLuar.viewOnceMessageV2Extension
      ) {
        messageType = 'viewOnceMessageV2';
      }

      content =
        isiPesan?.conversation ||
        isiPesan?.extendedTextMessage?.text ||
        isiPesan?.imageMessage?.caption ||
        isiPesan?.videoMessage?.caption ||
        isiPesan?.documentMessage?.caption ||
        isiPesan?.text ||
        isiPesan?.selectedButtonId ||

        pilihanMenu(isiPesan) ||
        isiPesan?.selectedId ||
        isiPesan?.contentText ||
        isiPesan?.selectedDisplayText ||
        isiPesan?.title ||
        '';

      if (isiPesan?.reactionMessage) {
        messageType = 'reactionMessage';
        content = isiPesan.reactionMessage?.text || '[REACT DIHAPUS]';
      }

      if (isiPesan?.pollUpdateMessage) return null;
      if (isiPesan?.pinInChatMessage) return null;
    } else if (message.key.isViewOnce) {
      messageType = 'viewOnceMessage';
    } else {
      console.log('Tidak ada konten pesan yang dapat diproses.');

      return null;
    }

    const rawContent = content || '';

    let normalized = rawContent.replace(/\s+/g, ' ').trim();

    const prefixWithSpace = config.prefix.find((p) => normalized.startsWith(p + ' '));
    if (prefixWithSpace) {
      normalized = prefixWithSpace + normalized.slice(prefixWithSpace.length + 1);
    }

    const parts = normalized.split(' ');
    let command = parts[0].toLowerCase();

    const usedPrefix = config.prefix.find((p) => command.startsWith(p));

    command = usedPrefix
      ? command.slice(usedPrefix.length)
      : config.status_prefix
        ? false
        : command;

    const contentWithoutCommand = stripCommandToken(rawContent, prefixWithSpace);

    const ctxQuoted = bukaEphemeral(message.message)?.extendedTextMessage?.contextInfo;
    const quotedMessage = isQuoted
      ? {
          text: ctxQuoted?.quotedMessage?.conversation || '',
          sender: ctxQuoted?.participant || '',
          id: ctxQuoted?.stanzaId || '',
        }
      : null;

    return {
      id,
      timestamp: message.messageTimestamp,
      sender,
      senderLid,
      pushName,
      isGroup,
      fromMe,
      remoteJid,
      type: getMessageType(messageType),
      content: contentWithoutCommand,
      message,
      isTagSw: antitagsw,
      isTagSwGc,
      prefix: usedPrefix || '',
      command,
      fullText: normalized,

      rawText: rawContent,
      isQuoted,
      quotedMessage,
      mentionedJid:
        isiPesan?.extendedTextMessage?.contextInfo?.mentionedJid ||
        isiPesan?.imageMessage?.contextInfo?.mentionedJid ||
        isiPesan?.videoMessage?.contextInfo?.mentionedJid ||
        isiPesan?.documentMessage?.contextInfo?.mentionedJid ||
        isiPesan?.audioMessage?.contextInfo?.mentionedJid ||
        isiPesan?.stickerMessage?.contextInfo?.mentionedJid ||
        null ||
        false,
      isBot,
      alasanBot,
      isTagMeta,
      isForwarded,
      senderType,
      m: {
        remoteJid,
        key,
        message,
        sock,
        isDeleted,
        isEdited: objisEdited,
        m,
      },
    };
  } catch (error) {

    try {
      const key = m?.messages?.[0]?.key || {};
      logLine(
        'serialize.log',
        `[SERIALIZE_ERROR] ${error?.message || error} | MessageID: ${key.id || '-'} | RemoteJid: ${
          key.remoteJid || '-'
        } | Type: ${m?.type || '-'}`,
      );
    } catch {

    }
    console.error('[SERIALIZE_MESSAGE]', error?.message || error);
    return null;
  }
}

export default serializeMessage;
