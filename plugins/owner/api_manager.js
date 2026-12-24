import { reply } from '../../lib/utils.js';
import {
  upsertProvider,
  deleteProvider,
  getProvider,
  upsertFeatureEndpoint,
  upsertCustomEndpoint,
  deleteCustomEndpoint,
  listCustomEndpoints,
} from '../../lib/database.js';
import {
  ensureApiRegistrySeeded,
  listProviders,
  listFeatureEndpoints,
} from '../../lib/apiRegistry.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command } = messageInfo;
  ensureApiRegistrySeeded();

  const args = (content || '').trim().split(/\s+/).filter(Boolean);

  if (command === 'listprovider') {
    const items = listProviders();
    if (!items.length) {
      return await reply(m, '📭 Belum ada provider API terdaftar.');
    }
    let out = `🌐 *DAFTAR API PROVIDER* (${items.length})\n\n`;
    items.forEach((p, idx) => {
      const keyInfo = p.api_key ? `Key: ✅ (${p.key_param || 'apikey'})` : 'Key: -';
      out += `${idx + 1}. *${p.name}*\n   • URL: ${p.base_url}\n   • ${keyInfo}\n`;
    });
    return await reply(m, out.trimEnd());
  }

  if (command === 'addprovider') {
    const [name, baseUrl, apiKey = '', keyParam = 'apikey'] = args;
    if (!name || !baseUrl || !/^https?:\/\//i.test(baseUrl)) {
      return await reply(
        m,
        `⚠️ Format:\n*${prefix}addprovider <nama> <base_url> [apikey] [key_param]*\n\nContoh:\n*${prefix}addprovider hub https://api.domainmu.com KEY123 apikey*\n_(key_param bisa juga \`header:x-api-key\`)_`
      );
    }
    upsertProvider(name, baseUrl, apiKey, keyParam, 1);
    return await reply(
      m,
      `✅ Provider *${name.toLowerCase()}* berhasil disimpan.\n• URL: ${baseUrl}\n• Key Param: ${keyParam}`
    );
  }

  if (command === 'delprovider') {
    const [name] = args;
    if (!name) {
      return await reply(m, `⚠️ Contoh: *${prefix}delprovider hub*`);
    }
    const ok = deleteProvider(name);
    return await reply(
      m,
      ok ? `✅ Provider *${name}* dihapus.` : `⚠️ Provider *${name}* tidak ditemukan.`
    );
  }

  if (command === 'listendpoint') {
    const feats = listFeatureEndpoints();
    const customs = listCustomEndpoints();
    let out = `🔌 *MAPPING ENDPOINT FITUR* (${feats.length})\n\n`;
    feats.forEach((f, idx) => {
      const remap = f.param_map ? ` [${f.param_map}]` : '';
      out += `${idx + 1}. *${f.feature}* → \`${f.provider}\` \`${f.path}\`${remap}\n`;
    });
    if (customs.length) {
      out += `\n✨ *CUSTOM COMMAND ENDPOINT* (${customs.length})\n`;
      customs.forEach((c, idx) => {
        out += `${idx + 1}. *${prefix}${c.command}* → \`${c.provider}\` \`${c.path}\` (?${c.param_name}=)\n`;
      });
    }
    return await reply(m, out.trimEnd());
  }

  if (command === 'setendpoint') {
    const [feature, provider, path, paramMap = ''] = args;
    if (!feature || !provider || !path) {
      return await reply(
        m,
        `⚠️ Format:\n*${prefix}setendpoint <fitur> <provider> <slug_path> [param_map]*\n\nContoh:\n*${prefix}setendpoint enhance hub /v1/upscale url=image*`
      );
    }
    if (!getProvider(provider)) {
      return await reply(
        m,
        `⚠️ Provider *${provider}* belum terdaftar. Tambahkan dulu dengan *${prefix}addprovider*.`
      );
    }
    upsertFeatureEndpoint(feature, provider, path, { paramMap });
    return await reply(
      m,
      `✅ Fitur *${feature.toLowerCase()}* sekarang diarahkan ke:\n• Provider: \`${provider.toLowerCase()}\`\n• Path: \`${path}\`${paramMap ? `\n• Param Map: \`${paramMap}\`` : ''}`
    );
  }

  if (command === 'addendpoint') {
    const [cmdName, provider, path, paramName = 'q', resultPath = ''] = args;
    if (!cmdName || !provider || !path) {
      return await reply(
        m,
        `⚠️ Format:\n*${prefix}addendpoint <command_baru> <provider> <slug_path> [param_query] [result_path]*\n\nContoh:\n*${prefix}addendpoint animehd hub /v1/anime-hd url result.url*`
      );
    }
    if (!getProvider(provider)) {
      return await reply(
        m,
        `⚠️ Provider *${provider}* belum terdaftar. Tambahkan dulu dengan *${prefix}addprovider*.`
      );
    }
    upsertCustomEndpoint(cmdName, provider, path, { paramName, resultPath });
    return await reply(
      m,
      `✅ Custom command *${prefix}${cmdName.toLowerCase()}* berhasil dibuat!\n• Provider: \`${provider.toLowerCase()}\`\n• Path: \`${path}\`\n• Param: \`?${paramName}=\`${resultPath ? `\n• Result Path: \`${resultPath}\`` : ''}`
    );
  }

  if (command === 'delendpoint') {
    const [cmdName] = args;
    if (!cmdName) {
      return await reply(m, `⚠️ Contoh: *${prefix}delendpoint animehd*`);
    }
    const ok = deleteCustomEndpoint(cmdName);
    return await reply(
      m,
      ok ? `✅ Custom command *${cmdName}* dihapus.` : `⚠️ Custom command *${cmdName}* tidak ditemukan.`
    );
  }
}

export default {
  handle,
  Commands: [
    'addprovider',
    'delprovider',
    'listprovider',
    'setendpoint',
    'listendpoint',
    'addendpoint',
    'delendpoint',
  ],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: true,
};
