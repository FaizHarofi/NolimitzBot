const waitingQueue = [];
const activePairs = new Map();

export function getAnonPartner(jid) {
  return activePairs.get(jid) || null;
}

export function isWaitingAnon(jid) {
  return waitingQueue.includes(jid);
}

export function leaveAnonQueue(jid) {
  const idx = waitingQueue.indexOf(jid);
  if (idx !== -1) waitingQueue.splice(idx, 1);
}

export function startAnonMatch(jid) {
  if (activePairs.has(jid)) return { status: 'already_paired', partner: activePairs.get(jid) };
  if (waitingQueue.includes(jid)) return { status: 'waiting' };

  while (waitingQueue.length > 0) {
    const partner = waitingQueue.shift();
    if (partner && partner !== jid && !activePairs.has(partner)) {
      activePairs.set(jid, partner);
      activePairs.set(partner, jid);
      return { status: 'matched', partner };
    }
  }

  waitingQueue.push(jid);
  return { status: 'waiting' };
}

export function stopAnonMatch(jid) {
  leaveAnonQueue(jid);
  const partner = activePairs.get(jid);
  if (!partner) return null;
  activePairs.delete(jid);
  activePairs.delete(partner);
  return partner;
}
