const menfessSessions = new Map();

export function getMenfessSession(jid) {
  return menfessSessions.get(jid) || null;
}

export function setMenfessPair(jidA, jidB, meta = {}) {
  menfessSessions.set(jidA, { partnerJid: jidB, ...meta });
  menfessSessions.set(jidB, { partnerJid: jidA, ...meta });
}

export function clearMenfessPair(jid) {
  const session = menfessSessions.get(jid);
  if (!session) return null;
  menfessSessions.delete(jid);
  if (session.partnerJid) {
    menfessSessions.delete(session.partnerJid);
  }
  return session;
}
