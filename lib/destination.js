import config from '../config.js';

function getDestination() {
  return String(config.bot_destination || 'both')
    .toLowerCase()
    .trim();
}

function isDestinationAllowed(isGroup) {
  const destination = getDestination();

  if (destination === 'private') return !isGroup;
  if (destination === 'group') return Boolean(isGroup);

  return true;
}

export { getDestination, isDestinationAllowed };
