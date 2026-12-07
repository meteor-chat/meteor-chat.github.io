# Meteor Media Downloader Backend (Python + FastAPI + yt-dlp + ffmpeg)

Backend Docker untuk fitur **Meteor Downloader (`/dl`)** agar user bisa langsung mengunduh video/audio dari `https://meteor.fqh.workers.dev/dl` tanpa membuka terminal.

## Deploy Gratis (Pilih Salah Satu)

### Opsi A: Hugging Face Spaces (Disarankan - Gratis 2 vCPU & 16 GB RAM)
1. Buat Space baru di https://huggingface.co/new-space -> pilih SDK **Docker (Blank)**.
2. Upload 3 file dari folder ini (`Dockerfile`, `requirements.txt`, `app.py`) ke Space tersebut.
3. Setelah status **Running**, salin Direct URL Space: `https://<username>-<space-name>.hf.space`.

### Opsi B: Render (Gratis, langsung konek repo GitHub ini)
1. Buka https://dashboard.render.com -> **New Web Service** -> pilih repo `meteor-chat/meteor-chat.github.io`.
2. **Root Directory**: `backend/ytdlp` | **Language**: `Docker` | **Plan**: `Free`.
3. Setelah selesai build, salin URL service: `https://<nama-service>.onrender.com`.

## Hubungkan ke Cloudflare Worker (`meteor.fqh.workers.dev`)
Di **Cloudflare Dashboard -> Workers `meteor` -> Settings -> Variables and Secrets**, tambahkan:
- `YTDLP_BACKEND_URL`: URL dari Hugging Face Space / Render di atas (tanpa slash akhir).
- `YTDLP_BACKEND_SECRET` *(opsional)*: token acak yang sama di kedua sisi agar hanya Worker Meteor yang bisa memanggil backend.

## Uji Lokal
```bash
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 7860
```
