import levenshtein from 'fast-levenshtein';

const typoSessions = new Map();
const TTL_MS = 3 * 60 * 1000;

export function findTopClosestCommands(inputCommand, plugins, maxResults = 3) {
  const input = String(inputCommand || '').toLowerCase();
  if (!input) return [];

  const scored = new Map();
  for (const plugin of plugins || []) {
    const cmds = plugin?.Commands;
    if (!Array.isArray(cmds)) continue;
    for (const cmd of cmds) {
      if (typeof cmd !== 'string') continue;
      const lower = cmd.toLowerCase();
      if (scored.has(lower)) continue;
      const dist = levenshtein.get(input, lower);
      const maxLen = Math.max(input.length, lower.length);
      const sim = maxLen > 0 ? 1 - dist / maxLen : 0;
      if (sim >= 0.55) {
        scored.set(lower, { cmd, sim, dist });
      }
    }
  }

  return Array.from(scored.values())
    .sort((a, b) => b.sim - a.sim || a.dist - b.dist)
    .slice(0, maxResults);
}

export function saveTypoSuggestions(remoteJid, senderLid, suggestions, content, prefix) {
  const key = `${remoteJid}:${senderLid}`;
  typoSessions.set(key, {
    suggestions,
    content: content || '',
    prefix: prefix || '.',
    expiresAt: Date.now() + TTL_MS,
  });
}

export function consumeTypoSelection(remoteJid, senderLid, text) {
  const key = `${remoteJid}:${senderLid}`;
  const entry = typoSessions.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    typoSessions.delete(key);
    return null;
  }

  const idx = parseInt(String(text || '').trim(), 10);
  if (![1, 2, 3].includes(idx) || idx > entry.suggestions.length) return null;

  typoSessions.delete(key);
  return {
    command: entry.suggestions[idx - 1].cmd,
    content: entry.content,
    prefix: entry.prefix,
  };
}
