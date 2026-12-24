import config from '../config.js';
import { getSetting } from './database.js';

function getDestination() {
  return String(getSetting('bot_destination', config.bot_destination || 'both') || 'both')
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
