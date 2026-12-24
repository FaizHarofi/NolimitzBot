import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import config from '../../config.js';

const chatHistories = new Map();

async function handle(sock, messageInfo) {
  const { m, content, isQuoted, prefix, command, senderLid, remoteJid, message } = messageInfo;
  const input = (content || '').trim() || (isQuoted?.text || '').trim();

  if (!input) {
    return await reply(
      m,
      `⚠️ Masukkan pertanyaan!\nContoh: *${prefix}${command} apa itu ${config.bot_name || config.owner_name || 'Bot'}?*`
    );
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  const modelMap = {
    kimi: 'moonshotai/Kimi-K2-Instruct-0905',
    claila: 'meta-llama/Llama-3.3-70B-Instruct',
    deepseek: 'deepseek-ai/DeepSeek-V3.1',
  };
  const model = modelMap[command] || modelMap.deepseek;
  const histKey = `${command}:${senderLid}`;
  const history = chatHistories.get(histKey) || [];
  history.push({ role: 'user', content: input });
  if (history.length > 12) history.splice(0, history.length - 12);
  chatHistories.set(histKey, history);

  try {
    const res = await fetch('https://api.deepinfra.com/v1/openai/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/137.0.0.0 Mobile Safari/537.36',
      },
      body: JSON.stringify({ model, messages: history }),
    });
    const json = await res.json();
    const ans = json?.choices?.[0]?.message?.content;
    if (!ans) {
      return await reply(m, '🍂 AI tidak mengembalikan jawaban.');
    }
    history.push({ role: 'assistant', content: ans });
    await reply(m, ans);
  } catch (err) {
    await reply(m, `🍂 Gagal menghubungi server AI: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['deepseek', 'kimi', 'claila'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
