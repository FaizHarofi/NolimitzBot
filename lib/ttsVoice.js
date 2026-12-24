import ApiAutoresbotModule from 'api-autoresbot';
import config from '../config.js';
import { textToAudio } from './features.js';

const ApiAutoresbot = ApiAutoresbotModule.default || ApiAutoresbotModule;

export async function getVoiceBuffer(text) {
  if (config.APIKEY) {
    try {
      const api = new ApiAutoresbot(config.APIKEY);
      const buffer = await api.getBuffer('/api/tts', { text });
      if (buffer?.length) return buffer;
    } catch (err) {
      console.warn('[VN] /api/tts gagal, pakai Google TTS:', err.message);
    }
  }

  try {
    const buffer = await textToAudio(text);
    if (buffer?.length) return buffer;
  } catch (err) {
    console.warn('[VN] fallback textToAudio gagal:', err.message);
  }

  return null;
}
