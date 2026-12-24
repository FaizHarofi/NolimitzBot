import fs from 'fs';
import './lib/netBootstrap.js';

import './lib/version.js';
import { checkAndInstallModules, clearDirectory, warning } from './lib/utils.js';

console.log(`[✔] Start App ...`);

const [major] = process.versions.node.split('.').map(Number);

if (major < 20) {
  console.error(`❌ Script ini hanya kompatibel Minimal Node.js versi 20.x`);
  console.error(
    `ℹ️ Jika kamu menjalankan script ini melalui panel, buka menu *Startup*, lalu ubah *Docker Image* ke versi Node.js 20`,
  );

  setTimeout(() => process.exit(1), 60_000);
} else {
  if (!fs.existsSync('./config.js') && fs.existsSync('./config.js.example')) {
    fs.copyFileSync('./config.js.example', './config.js');
    console.log('[✔] config.js dibuat otomatis dari config.js.example');
  }
  const { syncConfigFromExample } = await import('./lib/configSync.js');
  syncConfigFromExample('./config.js', './config.js.example');
  const config = (await import('./config.js')).default;
  process.env.TZ = config.timezone || 'Asia/Jakarta';

  const BOT_NUMBER = config.phone_number_bot || '';

  async function reportCrash(status) {

  }

  const { logError } = await import('./lib/errorLogger.js');

  process.on('uncaughtException', (err) => {
    console.log('========== UNCAUGHT EXCEPTION ==========');
    console.log('Message:', err?.message);
    console.log('Code:', err?.code);
    console.log('Stack:', err?.stack);
    console.log('=========================================');
    logError(err, { plugin: 'process', command: 'uncaughtException' });
  });

  process.on('unhandledRejection', (err) => {
    console.log('========== UNHANDLED REJECTION ==========');
    console.log('Message:', err?.message);
    console.log('Code:', err?.code);
    console.log('Stack:', err?.stack);
    console.log('=========================================');
    logError(err, { plugin: 'process', command: 'unhandledRejection' });
    import('./lib/diskGuard.js').then(({ tanganiErrorDisk }) => tanganiErrorDisk(err)).catch(() => {});
  });

  try {
    clearDirectory('./tmp');

    const { mulaiPenjagaDisk } = await import('./lib/diskGuard.js');
    mulaiPenjagaDisk();

    const { mulaiPengawasJadibot } = await import('./lib/jadibotGuard.js');
    mulaiPengawasJadibot();

    setInterval(
      () => {

        clearDirectory('./tmp');
      },
      3 * 60 * 60 * 1000,
    );

    console.log('[✔] Cache cleaned successfully.');

    await checkAndInstallModules([
      'follow-redirects',
      'jimp@1.6.0',
      'qrcode-reader',
      'wa-sticker-formatter',
      'api-autoresbot@1.0.6',
      'extract-zip',
    ]);

    try {
      await checkAndInstallModules(['express@^5.1.0']);
    } catch (error) {
      warning('Dashboard', `Gagal menginstal express: ${error.message}`);
    }

    try {
      const { applyUpdateIfExists } = await import('./plugins/owner/update.js');

      await applyUpdateIfExists();
    } catch (error) {
      console.log('Error Apply Update');
    }

    const { initDatabase } = await import('./lib/database.js');
    initDatabase();
    console.log('[✔] SQLite database ready.');

    const { start_app } = await import('./lib/startup.js');
    await start_app();

    import('./dashboard/index.js')
      .then(({ startDashboard }) => startDashboard())
      .catch((err) => warning('Dashboard', `Tidak dijalankan: ${err.message}`));
  } catch (err) {
    console.error('Error dalam proses start_app:', err.message);
    logError(err, { plugin: 'process', command: 'start_app' });
    await reportCrash('inactive');
    process.exit(1);
  }

  const gracefulShutdown = async (signal) => {
    console.log(`[⚠] ${signal} received. Closing database...`);
    try {
      const { closeDatabase } = await import('./lib/database.js');
      closeDatabase();
    } catch (e) {

    }
    process.exit(0);
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
