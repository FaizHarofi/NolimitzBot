import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import axios from 'axios';
import extract from 'extract-zip';
import fse from 'fs-extra';
import config from '../../config.js';
import { getSetting, closeDatabase } from '../../lib/database.js';
import { syncConfigFromExample } from '../../lib/configSync.js';

const UPDATE_STATE_FILE = '.update_state.json';

const WHITELIST = new Set([
  'config.js',
  'local.config.js', // override lokal milik user, tidak ada di GitHub
  '.env',
  'strings.js',
  'update.js',
  'database',
  'node_modules',
  '.git',
  'session',
  'version.txt',
  'restaring.txt',
  UPDATE_STATE_FILE,
  'update_temp',
  'update.zip',
  'update.lock', // ✅ penting
]);

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Pengecekan versi & changelog GitHub ─────────────────────────────

function parseGitHubArchiveUrl(url) {
  if (!url) return null;
  let match = url.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/archive\/(?:refs\/heads\/)?([^/]+?)\.zip(?:[?#].*)?$/i
  );
  if (match) {
    return { owner: match[1], repo: match[2].replace(/\.git$/i, ''), branch: match[3] };
  }
  match = url.match(
    /^https?:\/\/codeload\.github\.com\/([^/]+)\/([^/]+)\/zip\/(?:refs\/heads\/)?([^/?#]+)(?:[?#].*)?$/i
  );
  if (match) {
    return { owner: match[1], repo: match[2].replace(/\.git$/i, ''), branch: match[3] };
  }
  return null;
}

function getLocalCommitSha(cwd) {
  const statePath = path.join(cwd, UPDATE_STATE_FILE);
  if (fs.existsSync(statePath)) {
    try {
      const state = JSON.parse(fs.readFileSync(statePath, 'utf-8'));
      if (state?.sha) return state.sha;
    } catch {}
  }

  // Fallback jika repo di-clone langsung via git
  try {
    const headPath = path.join(cwd, '.git', 'HEAD');
    if (fs.existsSync(headPath)) {
      const head = fs.readFileSync(headPath, 'utf-8').trim();
      if (head.startsWith('ref: ')) {
        const refPath = path.join(cwd, '.git', head.slice(5).trim());
        if (fs.existsSync(refPath)) {
          return fs.readFileSync(refPath, 'utf-8').trim();
        }
      } else if (/^[0-9a-f]{40}$/i.test(head)) {
        return head;
      }
    }
  } catch {}

  return null;
}

function formatRelativeTime(isoDate) {
  if (!isoDate) return '';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return '';
  const menit = Math.floor(diffMs / 60000);
  if (menit < 1) return 'baru saja';
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.floor(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  const hari = Math.floor(jam / 24);
  return `${hari} hari lalu`;
}

function formatWaktuUpdate(isoDate) {
  if (!isoDate) return '-';
  const tz = config.timezone || 'Asia/Jakarta';
  const dateObj = new Date(isoDate);
  if (Number.isNaN(dateObj.getTime())) return String(isoDate);
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: tz,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dateObj);
  const tzLabel = tz === 'Asia/Jakarta' ? 'WIB' : tz === 'Asia/Makassar' ? 'WITA' : tz === 'Asia/Jayapura' ? 'WIT' : tz;
  const rel = formatRelativeTime(isoDate);
  return rel ? `${formatted} ${tzLabel} (${rel})` : `${formatted} ${tzLabel}`;
}

async function fetchGitHubUpdateInfo(repoInfo, localSha) {
  const headers = {
    'User-Agent': 'NolimitzBot-Updater',
    Accept: 'application/vnd.github+json',
  };
  const baseApi = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}`;

  const latestRes = await axios.get(
    `${baseApi}/commits/${encodeURIComponent(repoInfo.branch)}`,
    { headers, timeout: 15000 }
  );

  const latest = latestRes.data;
  const latestSha = latest.sha;
  const latestMessage = (latest.commit?.message || '-').split('\n')[0].trim();
  const latestDate = latest.commit?.committer?.date || latest.commit?.author?.date || null;
  const latestAuthor = latest.commit?.author?.name || latest.author?.login || '-';

  let commits = [];
  let aheadBy = null;

  if (localSha && localSha !== latestSha) {
    try {
      const cmpRes = await axios.get(
        `${baseApi}/compare/${encodeURIComponent(localSha)}...${encodeURIComponent(repoInfo.branch)}`,
        { headers, timeout: 15000 }
      );
      aheadBy = cmpRes.data?.ahead_by ?? null;
      commits = (cmpRes.data?.commits || []).slice().reverse().map((c) => ({
        sha: c.sha,
        message: (c.commit?.message || '-').split('\n')[0].trim(),
        date: c.commit?.committer?.date || c.commit?.author?.date || null,
      }));
    } catch {
      // Fallback jika localSha tidak ada di riwayat remote
    }
  }

  if (!commits.length && (!localSha || localSha !== latestSha)) {
    try {
      const listRes = await axios.get(
        `${baseApi}/commits?sha=${encodeURIComponent(repoInfo.branch)}&per_page=5`,
        { headers, timeout: 15000 }
      );
      commits = (listRes.data || []).map((c) => ({
        sha: c.sha,
        message: (c.commit?.message || '-').split('\n')[0].trim(),
        date: c.commit?.committer?.date || c.commit?.author?.date || null,
      }));
    } catch {
      commits = [{ sha: latestSha, message: latestMessage, date: latestDate }];
    }
  }

  return {
    latestSha,
    shortSha: latestSha.slice(0, 7),
    message: latestMessage,
    date: latestDate,
    author: latestAuthor,
    aheadBy,
    commits,
  };
}

// ─── Download dengan retry ───────────────────────────────────────────
//
// File update diunduh dari GitHub, bukan dari server API autoresbot. URL
// archive dialihkan ke codeload.github.com yang MEMBUAT zip saat diminta, dan
// sesekali gateway-nya timeout (HTTP 504) atau sibuk (502/503/429). Kondisi itu
// sementara, jadi cukup dicoba ulang — sebelumnya satu kegagalan langsung
// berakhir "❌ UPDATE FAILED Request failed with status code 504".
const MAX_PERCOBAAN = 3;
const JEDA_PERCOBAAN_MS = [5000, 10000]; // jeda sebelum percobaan ke-2 dan ke-3
const BATAS_MACET_MS = 60000; // download dibatalkan bila tidak ada data 60 detik

/** Error yang layak dicoba ulang: jaringan putus/timeout, 5xx, dan 429. */
function bisaDicobaUlang(error) {
  const status = error?.response?.status;
  if (status) return status >= 500 || status === 429;
  return true; // tidak ada respons -> masalah jaringan/timeout/stream putus
}

/** Pesan yang dimengerti owner, bukan hanya "Request failed with status code 504". */
function jelaskanError(error) {
  const status = error?.response?.status;
  if (status === 504) return 'Server GitHub timeout (HTTP 504) saat menyiapkan file update';
  if (status === 502 || status === 503) return `Server GitHub sedang sibuk (HTTP ${status})`;
  if (status === 429) return 'Terlalu banyak permintaan ke GitHub (HTTP 429)';
  if (status === 404) return 'File update tidak ditemukan di GitHub (HTTP 404)';
  if (status === 403) return 'Akses ke GitHub ditolak / rate limit tercapai (HTTP 403)';
  if (status) return `GitHub membalas HTTP ${status}`;
  if (error?.code === 'ENOTFOUND' || error?.code === 'EAI_AGAIN') {
    return 'Tidak bisa menghubungi GitHub (DNS gagal / tidak ada internet)';
  }
  return error?.message || String(error);
}

/** Unduh sekali ke `dest`. Melempar error bila gagal di tahap mana pun. */
async function unduhSekali(url, dest) {
  const controller = new AbortController();
  let timer;
  const setelUlangTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => controller.abort(new Error('Download macet (tidak ada data selama 60 detik)')),
      BATAS_MACET_MS,
    );
  };

  setelUlangTimer();
  try {
    const res = await axios({
      url,
      responseType: 'stream',
      signal: controller.signal,
      timeout: BATAS_MACET_MS, // batas menunggu respons pertama
      maxRedirects: 5,
    });

    await new Promise((resolve, reject) => {
      const w = fs.createWriteStream(dest);
      res.data.on('data', setelUlangTimer);
      res.data.on('error', (err) => {
        w.destroy();
        reject(err);
      });
      controller.signal.addEventListener('abort', () => {
        const alasan = controller.signal.reason || new Error('Download dibatalkan');
        res.data.destroy(alasan);
        w.destroy();
        reject(alasan);
      });
      w.on('finish', resolve);
      w.on('error', reject);
      res.data.pipe(w);
    });
  } finally {
    clearTimeout(timer);
  }

  // Zip yang terpotong/berisi halaman error akan gagal saat extract dengan
  // pesan yang membingungkan — cek tanda tangan zip ("PK") lebih dulu.
  const fd = fs.openSync(dest, 'r');
  const kepala = Buffer.alloc(2);
  try {
    fs.readSync(fd, kepala, 0, 2, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (kepala.toString('ascii') !== 'PK') {
    throw new Error('File yang terunduh bukan zip yang valid (kemungkinan terpotong atau repo private)');
  }
}

/**
 * Unduh file update dengan maksimal MAX_PERCOBAAN kali percobaan.
 * @param {(percobaan:number, error:Error) => Promise<void>} [onRetry]
 */
async function unduhUpdate(url, dest, onRetry) {
  let errorTerakhir;
  let jumlahPercobaan = 0;
  for (let percobaan = 1; percobaan <= MAX_PERCOBAAN; percobaan++) {
    jumlahPercobaan = percobaan;
    try {
      await unduhSekali(url, dest);
      return;
    } catch (error) {
      errorTerakhir = error;
      await fse.remove(dest).catch(() => {}); // buang file setengah jadi
      console.log(`⚠️ Download update gagal (${percobaan}/${MAX_PERCOBAAN}): ${jelaskanError(error)}`);

      if (percobaan === MAX_PERCOBAAN || !bisaDicobaUlang(error)) break;
      await onRetry?.(percobaan + 1, error);
      await delay(JEDA_PERCOBAAN_MS[percobaan - 1] ?? 10000);
    }
  }
  const err = new Error(jelaskanError(errorTerakhir));
  err.cause = errorTerakhir;
  err.jumlahPercobaan = jumlahPercobaan;
  throw err;
}

// copy kuat (anti gagal)
async function forceCopy(src, dest, retry = 5) {
  for (let i = 0; i < retry; i++) {
    try {
      await fse.copy(src, dest, {
        overwrite: true,
        errorOnExist: false,
      });
      return;
    } catch (e) {
      if (i === retry - 1) throw e;
      await delay(800);
    }
  }
}

// proses apply update (dipakai saat start ulang)
export async function applyUpdateIfExists() {
  const cwd = process.cwd();
  const lockFile = path.join(cwd, 'update.lock');
  const tmp = path.join(cwd, 'update_temp');

  if (!fs.existsSync(lockFile)) return;

  console.log('🔁 Melanjutkan update...');

  let pendingMeta = null;
  try {
    const rawLock = fs.readFileSync(lockFile, 'utf-8').trim();
    if (rawLock.startsWith('{')) {
      pendingMeta = JSON.parse(rawLock);
    }
  } catch {}

  try {
    const dirs = fs.readdirSync(tmp).filter((f) => {
      const full = path.join(tmp, f);
      return fs.existsSync(full) && fs.statSync(full).isDirectory();
    });

    if (!dirs.length) throw new Error('Folder update tidak ditemukan');

    const source = path.join(tmp, dirs[0]);

    // hapus lama
    console.log('🧹 Cleaning...');
    for (const item of fs.readdirSync(cwd)) {
      if (WHITELIST.has(item)) continue;

      const p = path.join(cwd, item);
      try {
        await fse.remove(p);
        console.log('[REMOVE]', item);
      } catch {
        console.log('[LOCKED]', item);
      }
    }

    // copy baru
    console.log('🚀 Copying...');
    for (const item of fs.readdirSync(source)) {
      if (WHITELIST.has(item)) continue;

      const srcPath = path.join(source, item);
      const destPath = path.join(cwd, item);

      try {
        await forceCopy(srcPath, destPath);
        console.log('[COPIED]', item);
      } catch {
        console.log('[SKIPPED]', item);
      }
    }

    // Sinkronkan kode & bank soal di dalam database/ (tanpa menyentuh bot.db*, additional/, audio/, vault/)
    for (const sub of ['menu.js', 'temporary_db', 'games', 'quotes']) {
      const srcSub = path.join(source, 'database', sub);
      const destSub = path.join(cwd, 'database', sub);
      if (!fs.existsSync(srcSub)) continue;
      await fse.remove(destSub).catch(() => {});
      await forceCopy(srcSub, destSub).catch(() => {});
    }
    const srcAssets = path.join(source, 'database', 'assets');
    const destAssets = path.join(cwd, 'database', 'assets');
    if (fs.existsSync(srcAssets)) {
      await fse.ensureDir(destAssets);
      for (const file of fs.readdirSync(srcAssets)) {
        await forceCopy(path.join(srcAssets, file), path.join(destAssets, file)).catch(() => {});
      }
      const oldTruthDare = path.join(destAssets, 'game truth dare.jpg');
      if (fs.existsSync(oldTruthDare)) await fse.remove(oldTruthDare).catch(() => {});
    }

    syncConfigFromExample(path.join(cwd, 'config.js'), path.join(cwd, 'config.js.example'));

    if (pendingMeta?.sha) {
      fs.writeFileSync(
        path.join(cwd, UPDATE_STATE_FILE),
        JSON.stringify(
          {
            sha: pendingMeta.sha,
            date: pendingMeta.date || null,
            message: pendingMeta.message || '',
            author: pendingMeta.author || '',
            updatedAt: new Date().toISOString(),
          },
          null,
          2
        )
      );
    }

    // cleanup
    await fse.remove(tmp);
    await fse.remove(path.join(cwd, 'update.zip'));
    await fse.remove(lockFile);

    console.log('✅ Update selesai');
  } catch (e) {
    console.error('❌ Gagal apply update:', e.message);
  }
}

// command dari WhatsApp
export async function handle(sock, m) {
  const jid = m.remoteJid;
  const cwd = process.cwd();
  const serverUrl = (getSetting('update_url', config.update_url || '') || '').trim();

  if (!serverUrl) {
    return await sock.sendMessage(
      jid,
      {
        text: '⚠️ *URL update belum diatur.*\nIsi `UPDATE_URL` di `config.js` dengan link archive zip repo GitHub kamu, mis:\n`https://github.com/username/repo/archive/refs/heads/main.zip`',
      },
      { quoted: m.message }
    );
  }

  const arg = (m.content || '').trim().toLowerCase();
  const isConfirm = ['confirm', 'y', 'yes', 'ya', 'lanjut'].includes(arg);
  const isForce = ['force', 'paksa'].includes(arg);
  const repoInfo = parseGitHubArchiveUrl(serverUrl);
  const localSha = getLocalCommitSha(cwd);

  // Mode cek / pra-konfirmasi (kecuali force)
  let remoteInfo = null;
  if (repoInfo) {
    await sock.sendMessage(jid, {
      react: { text: isConfirm || isForce ? '⏳' : '🔍', key: m.message.key },
    });

    try {
      remoteInfo = await fetchGitHubUpdateInfo(repoInfo, localSha);
    } catch (err) {
      if (!isConfirm && !isForce) {
        return await sock.sendMessage(
          jid,
          {
            text: `⚠️ *Gagal memeriksa pembaruan dari GitHub*\n${jelaskanError(err)}\n\nJika tetap ingin mengunduh ulang, ketik *.update force*.`,
          },
          { quoted: m.message }
        );
      }
    }

    if (remoteInfo && !isForce) {
      const isSameVersion = Boolean(localSha && localSha === remoteInfo.latestSha);

      if (isSameVersion) {
        await sock.sendMessage(jid, {
          react: { text: '✅', key: m.message.key },
        });
        return await sock.sendMessage(
          jid,
          {
            text:
              `✅ *Bot sudah menggunakan versi terbaru!*\n\n` +
              `• *Commit:* \`${remoteInfo.shortSha}\`\n` +
              `• *Waktu update:* ${formatWaktuUpdate(remoteInfo.date)}\n` +
              `• *Author:* ${remoteInfo.author}\n` +
              `• *Catatan:* ${remoteInfo.message}\n\n` +
              `_Tidak ada perubahan baru. Jika tetap ingin unduh ulang, ketik_ *.update force*.`,
          },
          { quoted: m.message }
        );
      }

      if (!isConfirm) {
        const maxTampil = 8;
        const daftar = remoteInfo.commits
          .slice(0, maxTampil)
          .map((c, idx) => `${idx + 1}. \`${c.sha.slice(0, 7)}\` — ${c.message} _(${formatRelativeTime(c.date) || formatWaktuUpdate(c.date)})_`)
          .join('\n');
        const sisa = remoteInfo.commits.length > maxTampil
          ? `\n...dan ${remoteInfo.commits.length - maxTampil} commit lainnya.`
          : '';
        const jumlahBaru = remoteInfo.aheadBy ? ` (${remoteInfo.aheadBy} commit baru)` : '';

        return await sock.sendMessage(
          jid,
          {
            text:
              `📦 *Update Tersedia${jumlahBaru}!*\n\n` +
              `• *Versi saat ini:* ${localSha ? `\`${localSha.slice(0, 7)}\`` : '_Belum tercatat_'}\n` +
              `• *Versi terbaru:* \`${remoteInfo.shortSha}\`\n` +
              `• *Waktu update:* ${formatWaktuUpdate(remoteInfo.date)}\n` +
              `• *Author:* ${remoteInfo.author}\n\n` +
              `📝 *Apa yang baru:*\n${daftar}${sisa}\n\n` +
              `Ketik *.update confirm* untuk mengunduh dan menerapkan update.`,
          },
          { quoted: m.message }
        );
      }
    }
  } else if (!isConfirm && !isForce) {
    return await sock.sendMessage(
      jid,
      {
        text:
          `📦 *Konfirmasi Update*\n\n` +
          `URL update bukan format archive GitHub standar sehingga changelog otomatis tidak tersedia.\n` +
          `Ketik *.update confirm* untuk melanjutkan unduh & restart.`,
      },
      { quoted: m.message }
    );
  }

  await sock.sendMessage(jid, {
    react: { text: '⏳', key: m.message.key },
  });

  const zip = path.join(cwd, 'update.zip');
  const tmp = path.join(cwd, 'update_temp');
  const lockFile = path.join(cwd, 'update.lock');

  try {
    await fse.remove(tmp);
    await fse.ensureDir(tmp);

    // DOWNLOAD (maksimal 3x percobaan, lihat unduhUpdate)
    console.log('⬇️ Downloading...');
    await unduhUpdate(serverUrl, zip, async (percobaan, error) => {
      await sock
        .sendMessage(jid, {
          text: `⚠️ ${jelaskanError(error)}\n🔁 Mencoba lagi (${percobaan}/${MAX_PERCOBAAN})...`,
        })
        .catch(() => {});
    });

    // EXTRACT
    console.log('📦 Extracting...');
    await extract(zip, { dir: tmp });

    await delay(500);

    // cek folder hasil extract
    const dirs = fs.readdirSync(tmp).filter((f) => {
      const full = path.join(tmp, f);
      return fs.existsSync(full) && fs.statSync(full).isDirectory();
    });

    if (!dirs.length) throw new Error('Extract gagal');

    // buat lock (biar lanjut setelah restart + simpan metadata commit terbaru)
    const lockPayload = remoteInfo
      ? JSON.stringify({
          sha: remoteInfo.latestSha,
          date: remoteInfo.date,
          message: remoteInfo.message,
          author: remoteInfo.author,
        })
      : 'updating';
    fs.writeFileSync(lockFile, lockPayload);

    // Simpan target notif agar setelah restart bot membalas & mengubah reaksi jadi ✅
    try {
      const restartingPath = path.join(cwd, 'restaring.txt');
      const existing = fs.existsSync(restartingPath)
        ? fs.readFileSync(restartingPath, 'utf-8').trim()
        : '';
      const entry = JSON.stringify({
        jid,
        key: m.message.key,
        message: m.message.message || { conversation: '.update' },
        type: 'update',
        sha: remoteInfo?.shortSha || null,
      });
      fs.writeFileSync(restartingPath, existing ? `${existing}\n${entry}` : entry);
    } catch {}

    const infoVersi = remoteInfo ? ` (\`${remoteInfo.shortSha}\`)` : '';
    await sock.sendMessage(
      jid,
      {
        text: `✅ File update sudah siap${infoVersi}\n🔄 Restarting untuk apply update...`,
      },
      { quoted: m.message }
    );

    await delay(1500);

    try {
      sock.ev?.removeAllListeners?.();
      sock.end?.(undefined);
    } catch {}
    try {
      closeDatabase();
    } catch {}

    if (fs.existsSync('/home/container')) {
      process.exit(1);
    } else {
      const child = spawn(process.execPath, ['index.js'], {
        detached: true,
        stdio: 'inherit',
      });
      child.unref();
      process.exit(0);
    }
  } catch (e) {
    console.error('❌ Update gagal:', e.message);

    await fse.remove(zip).catch(() => {});
    await fse.remove(tmp).catch(() => {});

    const infoPercobaan = e.jumlahPercobaan > 1 ? `\n\nSudah dicoba ${e.jumlahPercobaan}x.` : '';
    await sock.sendMessage(
      jid,
      {
        text: `❌ UPDATE FAILED\n${e.message}${infoPercobaan}\nSilakan ulangi *.update* beberapa menit lagi.`,
      },
      { quoted: m.message }
    );
  }
}

export default {
  handle,
  Commands: ['update'],
  OnlyPremium: false,
  OnlyOwner: true,
};
