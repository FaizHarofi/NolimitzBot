import config from "../config.js";

const max_warnings = config.BADWORD.warning;

const badwordDetection = (() => {
  const senderLog = {};
  const warnings = {};

  return (sender) => {
    if (!senderLog[sender]) {
      senderLog[sender] = [];
    }

    if (!warnings[sender]) {
      warnings[sender] = 0;
    }

    if (warnings[sender] >= max_warnings) {
      return { status: "blocked", totalWarnings: warnings[sender] };
    }

    warnings[sender]++;
    return { status: "warning", totalWarnings: warnings[sender] };
  };
})();

export default badwordDetection;
