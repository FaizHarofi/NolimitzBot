# Nolimitz MD

Bot WhatsApp berbasis plugin (Node.js ESM + `baileys` v7.3.0 + `better-sqlite3`) yang ringan, siap dijalankan di PC maupun panel Pterodactyl, dan dilengkapi sistem Multi-Provider API Registry.

## Fitur Utama

- **Core & UX**:
  - Multi-style menu (`default`, `v1`, `v2`, `v3`) via `.setmenu` dengan badge role (`🅞` Owner, `🅐` Admin, `🅟` Premium)
  - Multi-style reply (`v1`, `v2`, `v3`) via `.setreply`
  - Dukungan timezone (`TIMEZONE` di `config.js`)
  - Console command logger & statistik pemakaian command (`.dashboard` / `.statcmd`)
  - Sticker command binding (`.setcmd`, `.delcmd`, `.listcmd`, `.lockcmd`)
  - Kontrol dinamis `.autoread`, `.autobio`, `.simulate`
- **Multi-Provider API & Dynamic Endpoint**:
  - Kelola banyak provider API sekaligus (`.addprovider`, `.delprovider`, `.listprovider`)
  - Assign/ganti slug endpoint tiap fitur tanpa edit kode (`.setendpoint`, `.listendpoint`)
  - Tambah command baru langsung dari endpoint provider lain (`.addendpoint`, `.delendpoint`)
- **Plugin Lengkap**:
  - **AI**: `deepseek`, `kimi`, `claila`, `flux`, `imgprompt`, `editimg`, `edithair`, `img2img`, `enhance`, dll.
  - **Downloader & Search**: `aio`, `videy`, `terabox`, `threads`, `douyin`, `blibili`, `sfile`, `soundcloud`, `mediafire`, `gdrive`, `cocofun`, `snackvideo`, `apk`, `ghstalk`, `npmstalk`, `igstalk`, `wikipedia`, `bingimage`, dll.
  - **Maker & Sticker**: `brathd`, `stickerpack`, `stickerly`, `tohitam`, `toghibli`, `tochibi`, `tolego`, `tozombie`, dll.
  - **Tools**: `whatmusic`, `tempmail`, `cekmail`, `compress`, `source`, `myip`, `checkhost`, `enc`, `kodebahasa`, efek audio (`bass`, `nightcore`, `slow`, `robot`, `reverse`, dll.).
  - **Group, Admin, Store, Games, Islami, Panel, Pushkontak**.

## Kebutuhan

- **Node.js 20.x** ke atas
- **FFmpeg** (untuk fitur stiker, efek audio, dan kompresi gambar)

## Instalasi & Menjalankan

```bash
git clone https://github.com/FaizHarofi/NolimitzBot.git
cd NolimitzBot
npm install --legacy-peer-deps
```

1. Salin `config.js.example` menjadi `config.js` (atau jalankan langsung `npm start` untuk dibuatkan otomatis), lalu atur `OWNER_NAME`, `DATA_OWNER`, `CONNECTION`, dan `APIKEY` di `config.js`.
2. Jika ingin menggunakan `.env` sebagai referensi variabel lingkungan, lihat `.env.example`.
3. Jalankan bot (sesi WhatsApp tersimpan otomatis di `session/baileys.sqlite`):

```bash
npm start
```

## Deploy di Pterodactyl

1. Gunakan Docker Image **Node.js 20** (atau lebih baru).
2. Upload file project atau hubungkan via Git ke repository GitHub kamu.
3. Pastikan `npm install` berjalan saat install/startup dan `ffmpeg` tersedia di container.

## Credits

- **Nolimitz Edition** — Pengembangan fitur tambahan AI, Downloader, Tools, Multi-Provider API Registry, dan UX (`typemenu`, `typereply`, `dashboard`, `setcmd`, dll.).
- **Azhari Creative / Autoresbot** ([github.com/autoresbot/resbot-md](https://github.com/autoresbot/resbot-md) | [autoresbot.com](https://autoresbot.com)) — Base script **Resbot MD 5.5.2** (open source).
- **WhiskeySockets / Baileys** ([github.com/WhiskeySockets/Baileys](https://github.com/WhiskeySockets/Baileys) | [baileys.wiki](https://baileys.wiki)) & **better-sqlite3** — WhatsApp Web protocol & SQLite storage engine.
