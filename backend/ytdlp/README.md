# Meteor Media Downloader Backend (Python + FastAPI + yt-dlp + ffmpeg + Deno)

Backend Docker untuk fitur **Meteor Downloader (`/dl`)** agar user bisa langsung mengunduh video/audio dari `https://meteor.fqh.workers.dev/dl` tanpa membuka terminal.

## Deploy Gratis Tanpa Kartu Kredit: Railway

1. Buka https://railway.com -> login dengan **GitHub** -> **New Project -> Deploy from GitHub repo** -> pilih `meteor-chat/meteor-chat.github.io`.
2. Di tab **Settings** service:
   - **Root Directory**: `/backend/ytdlp`
   - **Builder**: `Dockerfile` (`/backend/ytdlp/Dockerfile`)
   - **Public Networking**: klik **Generate Domain** dan arahkan ke port **`8080`** (Railway mengisi variabel `$PORT` otomatis).
   - **Serverless**: aktifkan **Enable Serverless** agar hemat kuota saat tidak dipakai.
3. Setelah status **Online**, salin URL domain `https://<service>.up.railway.app`.

## Mengaktifkan Cookies YouTube (`YTDLP_COOKIES_B64`)

YouTube membatasi IP datacenter cloud dengan pesan *"Sign in to confirm you're not a bot"*. Untuk melewatinya di Railway:

1. Login ke YouTube di browser memakai **akun Google cadangan/sekunder**, lalu ekspor `cookies.txt` (misalnya dengan ekstensi **Get cookies.txt LOCALLY**).
2. Ubah file `cookies.txt` menjadi Base64 satu baris di PowerShell Windows:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\path\ke\cookies.txt")) | Set-Clipboard
   ```
3. Buka Railway -> tab **Variables** -> tambah variable `YTDLP_COOKIES_B64` dengan nilai Base64 tersebut, lalu klik **Deploy**.
4. Cek `https://<service>.up.railway.app/health` — pastikan `"cookies": true` dan `"deno": true`.

> Alternatif environment variable lain yang didukung: `YTDLP_COOKIES_TEXT` atau `YTDLP_COOKIES_FILE`.

## Hubungkan ke Cloudflare Worker (`meteor.fqh.workers.dev`)

Di **Cloudflare Dashboard -> Workers `meteor` -> Settings -> Variables and Secrets**, atau via `npx wrangler secret put`:
- `YTDLP_BACKEND_URL`: URL Railway tanpa slash akhir (contoh `https://meteor-chatgithubio-production.up.railway.app`).
- `YTDLP_BACKEND_SECRET` *(opsional)*: token Bearer agar hanya Worker Meteor yang dapat memanggil backend.

## Uji Lokal

```bash
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 7860
```
