import fetch from 'node-fetch';
import config from '../config.js';
import {
  getProvider,
  upsertProvider,
  listProviders,
  getFeatureEndpoint,
  upsertFeatureEndpoint,
  listFeatureEndpoints,
  getCustomEndpoint,
} from './database.js';

const DEFAULT_PROVIDERS = [
  { name: 'autoresbot', baseUrl: 'https://api.autoresbot.com', apiKey: config.APIKEY || '', keyParam: 'apikey' },
  { name: 'faa', baseUrl: 'https://api-faa.my.id', apiKey: '', keyParam: '' },
  { name: 'flux_workers', baseUrl: 'https://fast-flux-demo.replicate.workers.dev', apiKey: '', keyParam: '' },
];

const DEFAULT_FEATURE_ENDPOINTS = [
  { feature: 'enhance', provider: 'autoresbot', path: '/api/tools/remini', paramMap: '' },
  { feature: 'editimg', provider: 'faa', path: '/faa/editimg', paramMap: '' },
  { feature: 'edithair', provider: 'faa', path: '/faa/edithair', paramMap: '' },
  { feature: 'img2img', provider: 'faa', path: '/faa/editimg', paramMap: '' },
  { feature: 'brathd', provider: 'faa', path: '/faa/brathd', paramMap: '' },
  { feature: 'flux', provider: 'flux_workers', path: '/api/generate-image', paramMap: '' },
  { feature: 'igstalk', provider: 'faa', path: '/faa/igstalk', paramMap: '' },
  { feature: 'bingimage', provider: 'faa', path: '/faa/bingimg', paramMap: '' },
];

let seeded = false;

export function ensureApiRegistrySeeded() {
  if (seeded) return;
  seeded = true;

  for (const p of DEFAULT_PROVIDERS) {
    if (!getProvider(p.name)) {
      upsertProvider(p.name, p.baseUrl, p.apiKey, p.keyParam, 1);
    }
  }
  for (const f of DEFAULT_FEATURE_ENDPOINTS) {
    if (!getFeatureEndpoint(f.feature)) {
      upsertFeatureEndpoint(f.feature, f.provider, f.path, { paramMap: f.paramMap });
    }
  }
}

function parseParamMap(mapStr) {
  const out = {};
  if (!mapStr) return out;
  for (const pair of String(mapStr).split(',')) {
    const [from, to] = pair.split('=').map((s) => s.trim());
    if (from && to) out[from] = to;
  }
  return out;
}

function getByPath(obj, dotPath) {
  if (!dotPath || !obj) return undefined;
  return String(dotPath)
    .split('.')
    .reduce((acc, key) => (acc && acc[key] !== undefined ? acc[key] : undefined), obj);
}

export async function callProviderRequest({
  providerName,
  path,
  method = 'GET',
  params = {},
  paramMap = '',
  responseType = 'auto',
  resultPath = '',
}) {
  ensureApiRegistrySeeded();

  const provider = getProvider(providerName);
  if (!provider) {
    throw new Error(`Provider '${providerName}' belum terdaftar.`);
  }
  if (!provider.enabled) {
    throw new Error(`Provider '${providerName}' sedang nonaktif.`);
  }

  const remap = parseParamMap(paramMap);
  const mappedParams = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (v === undefined || v === null || v === '') continue;
    mappedParams[remap[k] || k] = v;
  }

  const headers = {
    'User-Agent': 'Nolimitz-MD/1.0',
  };

  if (provider.api_key && provider.key_param) {
    if (provider.key_param.startsWith('header:')) {
      const headerName = provider.key_param.slice(7).trim();
      if (headerName) headers[headerName] = provider.api_key;
    } else if (!mappedParams[provider.key_param]) {
      mappedParams[provider.key_param] = provider.api_key;
    }
  }

  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  let targetUrl = `${provider.base_url}${cleanPath}`;
  const fetchOpts = { method: String(method || 'GET').toUpperCase(), headers };

  if (fetchOpts.method === 'GET') {
    const qs = new URLSearchParams(
      Object.entries(mappedParams).map(([k, v]) => [k, String(v)])
    ).toString();
    if (qs) targetUrl += (targetUrl.includes('?') ? '&' : '?') + qs;
  } else {
    headers['Content-Type'] = 'application/json';
    fetchOpts.body = JSON.stringify(mappedParams);
  }

  const res = await fetch(targetUrl, fetchOpts);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} dari provider ${provider.name}`);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isBinary =
    responseType === 'buffer' ||
    contentType.startsWith('image/') ||
    contentType.startsWith('video/') ||
    contentType.startsWith('audio/') ||
    contentType.includes('octet-stream');

  if (isBinary) {
    const buffer = Buffer.from(await res.arrayBuffer());
    return { type: 'buffer', buffer, contentType };
  }

  const text = await res.text();
  try {
    const json = JSON.parse(text);
    const extracted = resultPath ? getByPath(json, resultPath) : undefined;
    return { type: 'json', data: json, extracted };
  } catch {
    return { type: 'text', text };
  }
}

export async function callFeatureEndpoint(feature, params = {}) {
  ensureApiRegistrySeeded();
  const mapping = getFeatureEndpoint(feature);
  if (!mapping) {
    throw new Error(`Mapping endpoint untuk fitur '${feature}' tidak ditemukan.`);
  }
  return await callProviderRequest({
    providerName: mapping.provider,
    path: mapping.path,
    method: mapping.method,
    params,
    paramMap: mapping.param_map,
    responseType: mapping.response_type,
    resultPath: mapping.result_path,
  });
}

export async function callCustomEndpoint(command, input = '') {
  ensureApiRegistrySeeded();
  const custom = getCustomEndpoint(command);
  if (!custom) return null;

  const params = {};
  if (input) {
    params[custom.param_name || 'q'] = input;
  }

  return await callProviderRequest({
    providerName: custom.provider,
    path: custom.path,
    method: custom.method,
    params,
    responseType: custom.response_type,
    resultPath: custom.result_path,
  });
}

export { listProviders, listFeatureEndpoints };
