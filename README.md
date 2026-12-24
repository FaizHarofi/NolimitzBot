# Nolimitz MD

Bot WhatsApp berbasis plugin (Node.js ESM + `baileys` v7.3.0 + `better-sqlite3`) dengan **670 command** di **20 kategori**, ringan, siap dijalankan di PC maupun panel Pterodactyl, dan dilengkapi sistem Multi-Provider API Registry.

## Fitur Utama

- **Core & UX**:
  - Multi-style menu (`v1` polosan, `v2` image, `v3` interactive) via `.setmenu` dengan badge role (`🅞` Owner, `🅐` Admin, `🅟` Premium)
  - Multi-style reply (`v1`, `v2`, `v3` dengan fallback aman ke teks biasa) via `.setreply`
  - **Typo Suggestion**: salah ketik command menampilkan hingga 3 saran — balas angka `1`–`3` untuk langsung eksekusi
  - **Auto-Sync `config.js`**: otomatis menambahkan opsi baru dari `config.js.example` saat startup tanpa menimpa pengaturan lama
  - **Auto-Update GitHub**: `.update` cek commit & changelog terbaru + waktu update -> `.update confirm` -> notifikasi & reaksi `✅` otomatis setelah restart
  - **Error Reporter Anti-Spam**: membalas singkat ke user saat fitur error dan mengirim detail ke owner (deduplikasi 1 jam)
  - Dukungan timezone (`TIMEZONE` di `config.js`), sticker command (`.setcmd`), statistik (`.dashboard` / `.statcmd`), `.autoread`, `.autobio`, `.autodl`
- **Multi-Provider API & Dynamic Endpoint**:
  - Kelola banyak provider API sekaligus (`.addprovider`, `.delprovider`, `.listprovider`)
  - Assign/ganti slug endpoint tiap fitur tanpa edit kode (`.setendpoint`, `.listendpoint`)
  - Tambah command baru langsung dari endpoint provider lain (`.addendpoint`, `.delendpoint`)
- **Plugin Lengkap (670 Command)**:
  - **Games & RPG (SQLite)**: `joinrp`, `adventure`, `mining`, `hunt`, `buyhouse`, `inventori`, `rpgtop`, `werewolf` (`ww`), `hangman`, `slot`, `bonanza`, `trivia`, `siapakahaku`, `susunkata`, `tebakkimia`, `tebaktebakan`, `tebakml`, `tebakgame`, `tebaklogo`, `asahotak`, `tekateki`, `tebakkabupaten`, `blackjack`, `snakes`, `tictactoe`, `suit`, `family100`, `caklontong`, dll.
  - **Sosial, Quotes & Primbon**: `menfess`/`confess`, `anonymouschat` (`nextanon`, `stopanon`), `cerpen`, `joke`, `fact`, `katabucin`, `katagalau`, `motivasi`, `gombalan`, `quotesjawa`, `dilan`, `renungan`, `halah`–`holoh`, `weton`, `nomerhoki`, `kecocokannama`, `zodiak`, `shio`, `masasubur`, `artitarot`.
  - **AI**: `deepseek`, `kimi`, `claila`, `flux`, `imgprompt`, `editimg`, `edithair`, `img2img`, `enhance`, dll.
  - **Downloader & Search**: `aio`, `capcut`, `igs`, `.autodl` (TikTok/IG/FB otomatis), `videy`, `terabox`, `threads`, `douyin`, `bilibili`, `sfile`, `soundcloud`, `mediafire`, `gdrive`, `cocofun`, `snackvideo`, `apk`, `lyrics`, `ghstalk`, `npmstalk`, `igstalk`, `wikipedia`, `wikimedia`, `bingimage`, `define`, dll.
  - **Maker & Sticker**: `brathd`, `stickerpack`, `stickerly`, `sroast`, `bucinsertifikat`, `tololsertifikat`, `pacarsertifikat`, `tohitam`, `toghibli`, `tochibi`, `tolego`, `tozombie`, `tomaid`, `tojapanese`, dll.
  - **Tools & Media Vault**: `tofile`, `ebinary`/`dbinary`, `styletext`, `quoted`, `whatmusic`, `tempmail`, `compress`, `myip`, `checkhost`, `server`, `enc`, `addvn`/`addsticker`/`addimage`, efek audio (`bass`, `nightcore`, `slow`, `robot`, `reverse`, dll.).
  - **Group, Admin, Store, Panel & Pushkontak**: `infochat`, `listonline`, `ephemeral`, `closetime`/`opentime`, `suspend`/`unsuspend` server Pterodactyl, `addlist`, `pushkontak`, dll.

## Kebutuhan

- **Node.js 20.x** ke atas
- **FFmpeg** (untuk fitur stiker, efek audio, dan kompresi media)

## Instalasi & Menjalankan

```bash
git clone https://github.com/FaizHarofi/NolimitzBot.git
cd NolimitzBot
npm install
```

1. Jalankan `npm start` (atau salin `config.js.example` menjadi `config.js` secara manual), lalu atur `OWNER_NAME`, `DATA_OWNER` (contoh: `["628xxxxxxxxxx, Nama"]`), `CONNECTION` (`qr` / `pairing`), dan `UPDATE_URL` (`https://github.com/FaizHarofi/NolimitzBot/archive/refs/heads/main.zip`) di `config.js`.
2. Jika ingin menggunakan `.env` sebagai referensi variabel lingkungan, lihat `.env.example`.
3. Sesi WhatsApp tersimpan otomatis di `session/baileys.sqlite`.

```bash
npm start
```

## Deploy di Pterodactyl

1. Gunakan Docker Image **Node.js 20** (atau terbaru, mis. Node.js 25).
2. Upload file project atau hubungkan via Git ke repository GitHub kamu.
3. Pastikan `MAIN_FILE` diisi `index.js` dan startup command memakai `${MAIN_FILE: -3}` (bukan `"*.js"`).
4. Setelah berjalan, gunakan `.update` -> `.update confirm` langsung dari WhatsApp untuk memperbarui kode dari GitHub.

## Credits

- **Nolimitz Edition** — Pengembangan engine Baileys v7.3.0, RPG SQLite, Werewolf, Anonymous Chat, Menfess, Auto-Sync Config, Auto-Updater, Error Reporter, Multi-Provider API Registry, dan 670 command.
- **Azhari Creative / Autoresbot** ([github.com/autoresbot/resbot-md](https://github.com/autoresbot/resbot-md) | [autoresbot.com](https://autoresbot.com)) — Base script **Resbot MD 5.5.2** (open source).
- **WhiskeySockets / Baileys** ([github.com/WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) | [baileys.wiki](https://baileys.wiki)) & **better-sqlite3** — WhatsApp Web protocol & SQLite storage engine.
