import fs from 'fs';

export function syncConfigFromExample(
  configPath = './config.js',
  examplePath = './config.js.example'
) {
  try {
    if (!fs.existsSync(configPath) || !fs.existsSync(examplePath)) return [];

    let cfgText = fs.readFileSync(configPath, 'utf-8');
    const exText = fs.readFileSync(examplePath, 'utf-8');

    const exExportIdx = exText.indexOf('const config = {');
    const cfgExportIdx = cfgText.indexOf('const config = {');
    if (exExportIdx === -1 || cfgExportIdx === -1) return [];

    const exDeclSection = exText.slice(0, exExportIdx);
    const exExportSection = exText.slice(exExportIdx);

    const declRegex = /^const\s+([A-Z0-9_]+)\s*=\s*([^\n;]+;)/gm;
    const added = [];
    const missingDecls = [];
    const missingProps = [];

    let match;
    while ((match = declRegex.exec(exDeclSection)) !== null) {
      const varName = match[1];
      const fullDecl = match[0];

      const hasVar = new RegExp(`\\bconst\\s+${varName}\\b`).test(cfgText);
      if (hasVar) continue;

      missingDecls.push(fullDecl);

      const propRegex = new RegExp(`^\\s*([a-zA-Z0-9_]+)\\s*:\\s*${varName}\\s*,?.*$`, 'm');
      const propMatch = exExportSection.match(propRegex);
      if (propMatch) {
        const propLine = propMatch[0].trimEnd().endsWith(',')
          ? propMatch[0].trimEnd()
          : `${propMatch[0].trimEnd()},`;
        missingProps.push(propLine);
      }

      added.push(varName);
    }

    if (!added.length) return [];

    const declInsert = `\n// Opsi baru dari config.js.example\n${missingDecls.join('\n')}\n\n`;
    cfgText = cfgText.replace('const config = {', `${declInsert}const config = {`);

    if (missingProps.length) {
      cfgText = cfgText.replace(
        'const config = {',
        `const config = {\n${missingProps.join('\n')}`
      );
    }

    fs.writeFileSync(configPath, cfgText, 'utf-8');
    console.log(`[✔] config.js disinkronkan: menambahkan opsi baru (${added.join(', ')})`);
    return added;
  } catch (err) {
    console.error('[!] Gagal sinkronisasi config.js:', err.message);
    return [];
  }
}
