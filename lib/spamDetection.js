import config from "../config.js";

const spam_limit = config.SPAM.limit;
const spam_cooldown = config.SPAM.couldown * 1000;
const max_warnings = config.SPAM.warning;

const spamDetection = (() => {
  const senderLog = {};
  const warnings = {};

  return (sender) => {
    const now = Date.now();

    if (!senderLog[sender]) {
      senderLog[sender] = [];
    }

    if (!warnings[sender]) {
      warnings[sender] = 0;
    }

    senderLog[sender] = senderLog[sender].filter(
      (timestamp) => now - timestamp <= spam_cooldown
    );

    senderLog[sender].push(now);

    if (senderLog[sender].length > spam_limit) {
      warnings[sender] += 1;
      senderLog[sender] = [];

      if (warnings[sender] >= max_warnings) {
        return { status: "blocked", totalWarnings: warnings[sender] };
      }

      return { status: "warning", totalWarnings: warnings[sender] };
    }

    return { status: "safe", totalWarnings: warnings[sender] };
  };
})();

export default spamDetection;
