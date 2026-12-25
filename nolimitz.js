import chokidar from 'chokidar';
import config from './config.js';
const mode = config.mode;

import { findGroup } from './lib/group.js';
import chalk from 'chalk';
import handler from './lib/handler.js';
import mess from './strings.js';
import { updateParticipant } from './lib/cache.js';

import path from 'path';
import { handleActiveFeatures } from './lib/participant_update.js';
import { tanganiErrorDisk } from './lib/diskGuard.js';

import {
  logWithTime,
  log,
  danger,
  success,
  logTracking,
} from './lib/utils.js';
import { reportPluginError } from './lib/errorReporter.js';

import { isOwner, hasOwner, isPremiumUser, updateUser, findUser } from './lib/users.js';

import { reloadPlugins } from './lib/plugins.js';
import { incrementCommandHit, getCustomEndpoint, getSetting } from './lib/database.js';
import { isGlobalDisabled } from './lib/disableMenu.js';
import { callCustomEndpoint } from './lib/apiRegistry.js';
import { logCustom } from './lib/logger.js';
import { createBoundedMap } from './lib/boundedStore.js';
import {
  findTopClosestCommands,
  saveTypoSuggestions,
  consumeTypoSelection,
} from './lib/typoStore.js';
import { getDestination, isDestinationAllowed } from './lib/destination.js';
import { isAccGroup } from './lib/accGroups.js';
import { devDetect } from './lib/devlog.js';
import { chatBerhenti, chatSelesai, chatTahap, chatError, jejakAktif } from './lib/trace.js';
import { pecahRantai, jalankanRantai } from './lib/rantaiCommand.js';

const lastMessageTime = createBoundedMap({ max: 5000, ttl: 60 * 60 * 1000 });
const lastSent_participantUpdate = createBoundedMap({ max: 5000, ttl: 60 * 60 * 1000 });

const destinationNoticeAt = createBoundedMap({ max: 5000, ttl: 60 * 60 * 1000 });
const groupOnlyNoticeAt = createBoundedMap({ max: 5000, ttl: 10 * 60 * 1000 });

const sessionNoticeAt = createBoundedMap({ max: 5000, ttl: 60 * 60 * 1000 });
const pluginsPath = path.join(process.cwd(), 'plugins');
let plugins = [];

let readyPromise = null;
let pluginsLoaded = false;

function ensureReady() {
  if (!readyPromise) {
    const handlersReady = handler
      .initHandlers()
      .catch((error) => console.error('❌ ERROR: Gagal memuat handler:', error));

    const pluginsReady = reloadPlugins()
      .then((loadedPlugins) => {
        plugins = loadedPlugins;
        pluginsLoaded = true;
        logWithTime('System', `Load All Plugins done... (${plugins.length} plugin)`);
      })
      .catch((error) => {
        console.error('❌ ERROR: Gagal memuat plugins:', error);
      });

    readyPromise = Promise.all([handlersReady, pluginsReady]).then(() => {
      success('System', `Handler & plugin dimuat (${plugins.length} plugin)`);
    });
  }
  return readyPromise;
}

if (mode === 'development') {
  const watcher = chokidar.watch(pluginsPath, {
    persistent: true,
    ignoreInitial: true,
    ignored: /(^|[\/\\])\../,
  });

  watcher.on('change', (filePath) => {

    if (filePath.endsWith('.js') && pluginsLoaded) {
      logWithTime('System', `File changed: ${filePath}`);

      reloadPlugins()
        .then((loadedPlugins) => {
          plugins = loadedPlugins;
        })
        .catch((error) => {
          console.error('❌ ERROR: Gagal memuat plugins:', error);
        });
    }
  });

  logWithTime('System', 'Hot reload active in development mode.');
} else {
  logWithTime('System', 'Hot reload disabled in production mode.');
}

async function processMessage(sock, messageInfo) {
  const { remoteJid, isGroup, message, sender, senderLid, pushName, fullText, content, prefix, command } =
    messageInfo;

  const isPremiumUsers = isPremiumUser(senderLid) || isPremiumUser(sender);
  const isOwnerUsers = isOwner(senderLid) || isOwner(sender);

  if (String(config.mode).toLowerCase() === 'development' && !isAccGroup(remoteJid)) {
    const { isForwarded, isTagSw, isTagSwGc, type } = messageInfo;
    if (isForwarded && isGroup) devDetect('antiforward', { remoteJid, sender, isGroup });
    if (isTagSw || isTagSwGc) {
      devDetect('antitagsw', { remoteJid, sender, isGroup, isTagSwGc: Boolean(isTagSwGc) });
    }
    if (type === 'poll' && isGroup) devDetect('antipolling', { remoteJid, sender, isGroup });
  }

  try {

    const modeSetup = command === 'id' && !hasOwner();

    if (!isDestinationAllowed(isGroup) && !isOwnerUsers && !modeSetup) {

      const lastNotice = destinationNoticeAt.get(remoteJid);
      if (!lastNotice || Date.now() - lastNotice > 60_000) {
        destinationNoticeAt.set(remoteJid, Date.now());
        logWithTime('SYSTEM', `Destination handle only - ${getDestination()} chat`);
      }
      chatBerhenti(
        'Setelan DESTINATION',
        `bot hanya melayani chat '${getDestination()}'`,
        messageInfo,
      );
      return;
    }

    if (isGroup && !isOwnerUsers && !isAccGroup(remoteJid) && !modeSetup) {

      chatBerhenti('Sistem .acc', 'grup ini belum diaktifkan owner (ketik .acc di grup)', messageInfo);
      return;
    }

    if (typeof sock.sessionReady === 'function' && !sock.sessionReady()) {
      const lastNotice = sessionNoticeAt.get(remoteJid);
      if (!lastNotice || Date.now() - lastNotice > 60_000) {
        sessionNoticeAt.set(remoteJid, Date.now());
        logWithTime('SYSTEM', 'Sesi belum siap kirim pesan - pesan masuk dilewati');
      }
      chatBerhenti('Sesi WhatsApp', 'sesi sedang putus/reconnect, bot belum bisa mengirim', messageInfo);
      return;
    }

    await ensureReady();

    const shouldContinue = await handler.preProcess(sock, messageInfo);
    if (!shouldContinue) {
      chatBerhenti(
        `Handler: ${messageInfo.dihentikanOleh || 'tidak diketahui'}`,
        'fitur ini sengaja menghentikan pemrosesan pesan',
        messageInfo,
      );
      return;
    }

    let truncatedContent = fullText.length > 10 ? fullText.slice(0, 10) + '...' : fullText;

    const currentTime = Date.now();
    const lastTime = lastMessageTime.get(remoteJid);
    if (lastTime && currentTime - lastTime < config.rate_limit && prefix && !isOwnerUsers) {

      danger(
        pushName,
        jejakAktif()
          ? `Rate limit : ${truncatedContent} - chat ${remoteJid} baru dipakai ${currentTime - lastTime}ms lalu (batas ${config.rate_limit}ms)`
          : `Rate limit : ${truncatedContent}`,
      );
      chatBerhenti(
        'Rate limit',
        `chat ini baru dipakai ${currentTime - lastTime}ms lalu, batas ${config.rate_limit}ms (jendela dipakai BERSAMA satu grup)`,
        messageInfo,
      );
      return;
    }
    if (prefix) {
      lastMessageTime.set(remoteJid, currentTime);
    }

    if (truncatedContent.trim() && prefix) {

      const logMessage =
        config.mode === 'production'
          ? () => log(pushName, truncatedContent)
          : () => logWithTime('CHAT', `${pushName}(${sender.split('@')[0]}) - ${truncatedContent}`);

      logMessage();
    }

    if (!pushName || pushName.trim() === '') {
      logWithTime('DOUBLE CHAT', `${sender.split('@')[0]} - (No Name) - ${truncatedContent}`);

    }

    async function cekIzin(plugin, infoPlugin) {
      const cmd = infoPlugin.command;

      if (plugin.OnlyGroup && !isGroup) {
        chatBerhenti(`Plugin ${cmd}`, 'hanya untuk grup', infoPlugin);
        const lastNotice = groupOnlyNoticeAt.get(remoteJid);
        if (!lastNotice || Date.now() - lastNotice > 10 * 60 * 1000) {
          groupOnlyNoticeAt.set(remoteJid, Date.now());
          await sock.sendMessage(
            remoteJid,
            { text: mess.general.isGroup },
            { quoted: message },
          );
        }
        return false;
      }

      if (plugin.OnlyPremium && !isPremiumUsers && !isOwnerUsers) {
        logTracking(`Handler - Bukan premium (${cmd})`);
        chatBerhenti(`Plugin ${cmd}`, 'khusus user premium', infoPlugin);
        await sock.sendMessage(remoteJid, { text: mess.general.isPremium }, { quoted: message });
        return false;
      }

      if (plugin.OnlyOwner && !isOwnerUsers) {
        logTracking(`Handler - Bukan Owner (${cmd})`);
        chatBerhenti(`Plugin ${cmd}`, 'khusus owner', infoPlugin);
        await sock.sendMessage(remoteJid, { text: mess.general.isOwner }, { quoted: message });
        return false;
      }

      if (!isOwnerUsers && isGlobalDisabled(cmd, plugin.__category)) {
        logTracking(`Handler - Menu/Fitur dinonaktifkan global (${cmd})`);
        chatBerhenti(`Plugin ${cmd}`, 'dinonaktifkan oleh owner (global)', infoPlugin);
        await sock.sendMessage(
          remoteJid,
          { text: '⚠️ _Fitur ini sedang dinonaktifkan oleh Owner_' },
          { quoted: message },
        );
        return false;
      }

      let isGrubPremium = false;
      const settingGroups = await findGroup(remoteJid);
      if (settingGroups?.fitur?.premium && new Date(settingGroups.fitur.premium) > new Date()) {

        isGrubPremium = true;
      }

      return true;
    }

    const rantai = pecahRantai(messageInfo, plugins);

    if (rantai?.galat) {
      chatBerhenti('Rantai command', 'susunan rantai tidak valid', messageInfo);
      return await sock.sendMessage(remoteJid, { text: rantai.galat }, { quoted: message });
    }

    if (rantai?.langkah) {
      const urutan = rantai.langkah.map((l) => l.command).join(' -> ');
      chatTahap(`Rantai command dijalankan (${urutan})`, messageInfo);
      await jalankanRantai(sock, messageInfo, rantai.langkah, { plugins, cekIzin });
      chatSelesai(`Rantai command selesai (${urutan})`, messageInfo);
      return;
    }

    const pickedTypo =
      !prefix && /^[123]$/.test(String(fullText || '').trim())
        ? consumeTypoSelection(remoteJid, senderLid, fullText)
        : null;

    if (pickedTypo) {
      messageInfo.command = pickedTypo.command;
      messageInfo.content = pickedTypo.content;
      messageInfo.prefix = pickedTypo.prefix;
    }

    const activeCommand = pickedTypo ? pickedTypo.command : command;
    const activePrefix = pickedTypo ? pickedTypo.prefix : prefix;

    let commandFound = false;

    for (const plugin of plugins) {

      if (!Array.isArray(plugin?.Commands) || !plugin.Commands.includes(activeCommand)) continue;

      if (typeof plugin.handle !== 'function') {
        danger('Plugin', `Plugin untuk command "${activeCommand}" tidak punya fungsi handle`);
        continue;
      }

      commandFound = true;

      if (!(await cekIzin(plugin, messageInfo))) return;

      const chatType = messageInfo.isGroup ? `Group (${remoteJid})` : 'Private';
      console.log(
        chalk.cyan(
          `╭─[ COMMAND ]────────────────────────\n` +
            `│ • Command : ${activePrefix || ''}${activeCommand}\n` +
            `│ • User    : ${pushName || 'Unknown'} (${senderLid})\n` +
            `│ • Chat    : ${chatType}\n` +
            `╰────────────────────────────────────`
        )
      );
      try {
        incrementCommandHit(command);
      } catch {}

      chatTahap(`Plugin ${activeCommand} dijalankan`, messageInfo);
      let sentWaitReact = getSetting('areact', 'off') === 'on';
      let sentFinalReact = false;
      if (sentWaitReact) {
        sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
      }
      if (getSetting('autotyping', 'off') === 'on') {
        sock.sendPresenceUpdate('composing', remoteJid).catch(() => {});
      }

      const trackedSock = new Proxy(sock, {
        get(target, prop) {
          if (prop === 'sendMessage') {
            return async (jid, contentPayload, opts) => {
              const reactText = contentPayload?.react?.text;
              if (reactText) {
                if (reactText === '⏳') sentWaitReact = true;
                else sentFinalReact = true;
              }
              return await target.sendMessage(jid, contentPayload, opts);
            };
          }
          const val = target[prop];
          return typeof val === 'function' ? val.bind(target) : val;
        },
      });
      const trackedInfo = messageInfo.m
        ? { ...messageInfo, m: { ...messageInfo.m, sock: trackedSock } }
        : messageInfo;

      let pluginResult;
      try {
        pluginResult = await plugin.handle(trackedSock, trackedInfo);
        if (
          sentWaitReact &&
          !sentFinalReact &&
          !['restart', 'update'].includes(activeCommand)
        ) {
          sock.sendMessage(remoteJid, { react: { text: '✅', key: message.key } }).catch(() => {});
        }
      } catch (pluginError) {
        if (sentWaitReact && !sentFinalReact) {
          sock.sendMessage(remoteJid, { react: { text: '❌', key: message.key } }).catch(() => {});
        }
        logCustom('error', pluginError, `ERROR-PLUGIN-${activeCommand}.txt`);
        chatError(`Plugin ${activeCommand}`, pluginError, messageInfo);
        danger(activeCommand, `Error di plugin: ${pluginError?.message || pluginError}`);
        await reportPluginError(sock, {
          command: activeCommand,
          prefix: activePrefix,
          error: pluginError,
          messageInfo,
        });
        return;
      } finally {
        if (getSetting('autotyping', 'off') === 'on') {
          sock.sendPresenceUpdate('paused', remoteJid).catch(() => {});
        }
      }
      chatSelesai(`Plugin ${activeCommand} selesai`, messageInfo);

      logTracking(`Plugins - ${command} dijalankan oleh ${senderLid}`);

      if (pluginResult === false) {
        return;
      }
    }

    if (!commandFound && command && getCustomEndpoint(command)) {
      commandFound = true;
      try {
        incrementCommandHit(command);
      } catch {}
      const input = (content || '').trim() || (isQuoted?.text || '').trim();
      const res = await callCustomEndpoint(command, input);
      if (res?.type === 'buffer') {
        if (res.contentType.startsWith('video/')) {
          return await sock.sendMessage(remoteJid, { video: res.buffer }, { quoted: message });
        }
        if (res.contentType.startsWith('audio/')) {
          return await sock.sendMessage(remoteJid, { audio: res.buffer, mimetype: 'audio/mpeg' }, { quoted: message });
        }
        return await sock.sendMessage(remoteJid, { image: res.buffer }, { quoted: message });
      }
      if (res?.type === 'json') {
        const val = res.extracted ?? res.data?.url ?? res.data?.result ?? res.data?.data;
        const textOut = typeof val === 'string' ? val : JSON.stringify(val ?? res.data, null, 2);
        return await sock.sendMessage(remoteJid, { text: String(textOut).slice(0, 4000) }, { quoted: message });
      }
      if (res?.type === 'text') {
        return await sock.sendMessage(remoteJid, { text: res.text.slice(0, 4000) }, { quoted: message });
      }
    }

    if (!commandFound && prefix && command) {
      chatBerhenti('Pencarian command', `command '${prefix}${command}' tidak ada di folder plugins`, messageInfo);
    } else if (!commandFound) {

      chatSelesai('Pesan biasa - tidak ada command untuk dijalankan', messageInfo);
    }

    if (config.commandSimilarity && !commandFound) {
      const suggestions = findTopClosestCommands(command, plugins, 3);
      if (suggestions.length && command != '' && command.length < 25 && prefix) {
        saveTypoSuggestions(remoteJid, senderLid, suggestions, content, prefix);
        const listLines = suggestions
          .map((s, idx) => `${idx + 1}. *${prefix}${s.cmd}*`)
          .join('\n');
        logTracking(`Handler - Command tidak ditemukan (${command})`);
        return await sock.sendMessage(
          remoteJid,
          {
            text:
              `_Command *${command}* tidak ditemukan._\n\n` +
              `*Mungkin maksud Anda:*\n${listLines}\n\n` +
              `_Balas angka *1*–*${suggestions.length}* (berlaku 3 menit) untuk langsung menjalankan._`,
          },
          { quoted: message },
        );
      }
    }
  } catch (error) {
    logCustom('error', error, `ERROR-processMessage.txt`);
    tanganiErrorDisk(error);
    chatError('processMessage', error, messageInfo);
    danger(command, `Kesalahan di processMessage: ${error}`);
  }
}

async function participantUpdate(sock, messageInfo) {
  const { id, action, participants } = messageInfo;
  const now = Date.now();

  try {
    const settingGroups = await findGroup(id);
    const validActions = ['promote', 'demote', 'add', 'remove'];

    if (validActions.includes(action)) {
      try {

        await updateParticipant(sock, id, participants, action);
      } catch (e) {
        console.log('error updateParticipant :', e?.message || e);
      }
    } else {
      return console.log('action tidak valid :', action);
    }

    if (!isDestinationAllowed(true)) {
      return;
    }

    if (!isAccGroup(id)) {
      return;
    }

    if (settingGroups) {

      const target = participants?.[0];
      const kunci = `${id}-${action}-${typeof target === 'string' ? target : target?.id || ''}`;

      const lastSent = lastSent_participantUpdate.get(kunci);
      if (lastSent && now - lastSent < config.rate_limit) {
        return console.log(chalk.redBright(`Rate limit : ${kunci}`));
      }
      lastSent_participantUpdate.set(kunci, now);

      await handleActiveFeatures(sock, messageInfo, settingGroups.fitur);
    }
  } catch (error) {
    logCustom('error', error, `ERROR-participantUpdate.txt`);
    console.error(chalk.redBright(`Error: ${error.message}`));
  }
}

export { processMessage, participantUpdate, ensureReady };
