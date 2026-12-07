import asyncio
import base64
import ipaddress
import os
import re
import shutil
import socket
import tempfile
from pathlib import Path
from typing import Optional
from urllib.parse import quote, urlparse

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
from starlette.background import BackgroundTask
import yt_dlp

MAX_DURATION_SEC = int(os.getenv("MAX_DURATION_SEC", "3600"))
MAX_CONCURRENT = int(os.getenv("MAX_CONCURRENT_DOWNLOADS", "2"))
BACKEND_SECRET = os.getenv("YTDLP_BACKEND_SECRET", "").strip()
ALLOWED_ORIGINS = [
    o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()
]

app = FastAPI(title="Meteor Media Downloader Backend", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS or ["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

download_semaphore = asyncio.Semaphore(MAX_CONCURRENT)


class InfoRequest(BaseModel):
    url: str


def check_auth(request: Request) -> None:
    if not BACKEND_SECRET:
        return
    auth = request.headers.get("authorization", "")
    if auth != f"Bearer {BACKEND_SECRET}":
        raise HTTPException(status_code=401, detail="Unauthorized backend request.")


def validate_public_url(raw_url: str) -> str:
    url = (raw_url or "").strip()
    if not url or len(url) > 2048:
        raise HTTPException(status_code=400, detail="URL tidak valid.")
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="URL harus diawali http:// atau https://.")
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1") or host.endswith(".local"):
        raise HTTPException(status_code=400, detail="Host internal tidak diizinkan.")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise HTTPException(status_code=400, detail="Alamat IP lokal tidak diizinkan.")
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, None)
            for info in infos:
                addr = ipaddress.ip_address(info[4][0])
                if addr.is_private or addr.is_loopback or addr.is_link_local or addr.is_reserved:
                    raise HTTPException(status_code=400, detail="Host mengarah ke jaringan lokal.")
        except socket.gaierror:
            pass
    return url


def sanitize_filename(name: str, ext: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n]+', " ", name or "meteor-video")
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if not cleaned:
        cleaned = "meteor-video"
    cleaned = cleaned[:90].rstrip(" .")
    return f"{cleaned}.{ext.lstrip('.')}"


def load_cookies_bytes() -> Optional[bytes]:
    cookies_file = os.getenv("YTDLP_COOKIES_FILE", "").strip()
    if cookies_file and os.path.isfile(cookies_file):
        try:
            data = Path(cookies_file).read_bytes()
            if data.strip():
                return data
        except OSError:
            pass

    cookies_b64 = os.getenv("YTDLP_COOKIES_B64", "").strip()
    if cookies_b64:
        compact = re.sub(r"\s+", "", cookies_b64)
        try:
            data = base64.b64decode(compact, validate=False)
            if data.strip():
                return data
        except Exception:
            pass

    cookies_text = os.getenv("YTDLP_COOKIES_TEXT", "")
    if cookies_text.strip():
        normalized = cookies_text.replace("\\n", "\n") if "\n" not in cookies_text else cookies_text
        data = normalized.encode("utf-8")
        if data.strip():
            return data

    return None


def has_cookies_configured() -> bool:
    return bool(load_cookies_bytes())


def prepare_cookie_file(cookie_dir: Path) -> Optional[str]:
    data = load_cookies_bytes()
    if not data:
        return None
    cookie_path = cookie_dir / "cookies.txt"
    cookie_path.write_bytes(data)
    try:
        os.chmod(cookie_path, 0o600)
    except OSError:
        pass
    return str(cookie_path)


def classify_ytdlp_error(exc: Exception) -> HTTPException:
    msg = str(exc)
    low = msg.lower()
    if "sign in to confirm" in low or "not a bot" in low:
        if has_cookies_configured():
            detail = (
                "Cookies YouTube di server sudah kedaluwarsa atau perlu diperbarui "
                "('confirm you're not a bot'). Perbarui YTDLP_COOKIES_B64 di Railway."
            )
        else:
            detail = (
                "YouTube membatasi IP server cloud ('confirm you're not a bot'). "
                "Pasang YTDLP_COOKIES_B64 di Railway Variables agar YouTube bisa diunduh."
            )
        return HTTPException(status_code=429, detail=detail)
    if "private video" in low or "members-only" in low or "login required" in low:
        return HTTPException(status_code=403, detail="Video bersifat privat atau membutuhkan login.")
    if "video unavailable" in low or "not available" in low:
        return HTTPException(status_code=404, detail="Video tidak ditemukan atau tidak tersedia.")
    if "unsupported url" in low:
        return HTTPException(status_code=400, detail="URL atau situs tersebut belum didukung oleh yt-dlp.")
    return HTTPException(status_code=422, detail=f"Gagal memproses media: {msg[:240]}")


def base_ydl_opts(cookie_path: Optional[str] = None) -> dict:
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 20,
        "retries": 2,
    }
    if cookie_path:
        opts["cookiefile"] = cookie_path
    return opts


def extract_metadata(url: str) -> dict:
    with tempfile.TemporaryDirectory(prefix="meteor-ck-") as ck_dir:
        cookie_path = prepare_cookie_file(Path(ck_dir))
        opts = {**base_ydl_opts(cookie_path), "skip_download": True}
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
    if not info:
        raise HTTPException(status_code=404, detail="Metadata video tidak ditemukan.")
    if info.get("is_live"):
        raise HTTPException(status_code=400, detail="Live stream aktif belum didukung untuk diunduh.")
    duration = info.get("duration") or 0
    if duration and duration > MAX_DURATION_SEC:
        mins = MAX_DURATION_SEC // 60
        raise HTTPException(status_code=400, detail=f"Durasi video melebihi batas maksimal ({mins} menit).")

    heights = set()
    for fmt in info.get("formats") or []:
        h = fmt.get("height")
        vcodec = fmt.get("vcodec")
        if isinstance(h, int) and h > 0 and vcodec and vcodec != "none":
            heights.add(h)

    targets = [1080, 720, 480, 360]
    options = []
    for h in targets:
        if any(avail >= h for avail in heights) or not heights:
            options.append({"id": f"mp4_{h}", "label": f"MP4 {h}p", "kind": "video", "ext": "mp4", "height": h})
    if not options:
        options.append({"id": "mp4_best", "label": "MP4 Terbaik", "kind": "video", "ext": "mp4", "height": None})
    options.append({"id": "mp3_192", "label": "MP3 Audio (192 kbps)", "kind": "audio", "ext": "mp3", "height": None})

    return {
        "title": info.get("title") or "Untitled Video",
        "uploader": info.get("uploader") or info.get("channel") or "",
        "duration": int(duration) if duration else 0,
        "thumbnail": info.get("thumbnail") or "",
        "extractor": info.get("extractor_key") or info.get("extractor") or "",
        "webpageUrl": info.get("webpage_url") or url,
        "formats": options,
    }


def run_download(url: str, fmt_id: str, work_dir: Path) -> tuple[Path, str, str]:
    outtmpl = str(work_dir / "media.%(ext)s")
    with tempfile.TemporaryDirectory(prefix="meteor-ck-") as ck_dir:
        cookie_path = prepare_cookie_file(Path(ck_dir))
        opts = {**base_ydl_opts(cookie_path), "outtmpl": outtmpl}

        if fmt_id == "mp3_192":
            opts["format"] = "bestaudio/best"
            opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }
            ]
            target_ext = "mp3"
            media_type = "audio/mpeg"
        else:
            height_match = re.match(r"^mp4_(\d+)$", fmt_id)
            if height_match:
                h = int(height_match.group(1))
                opts["format"] = (
                    f"bestvideo[height<={h}][ext=mp4]+bestaudio[ext=m4a]/"
                    f"bestvideo[height<={h}]+bestaudio/best[height<={h}]/best"
                )
            else:
                opts["format"] = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best"
            opts["merge_output_format"] = "mp4"
            target_ext = "mp4"
            media_type = "video/mp4"

        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)

    duration = (info or {}).get("duration") or 0
    if duration and duration > MAX_DURATION_SEC:
        raise HTTPException(status_code=400, detail="Durasi video melebihi batas maksimal.")

    files = [
        p for p in work_dir.iterdir()
        if p.is_file() and p.name != "cookies.txt" and not p.name.endswith(".part")
    ]
    if not files:
        raise HTTPException(status_code=500, detail="File hasil unduhan tidak ditemukan.")
    preferred = [p for p in files if p.suffix.lower() == f".{target_ext}"]
    result_path = preferred[0] if preferred else max(files, key=lambda p: p.stat().st_size)
    ext = result_path.suffix.lstrip(".") or target_ext
    title = (info or {}).get("title") or "meteor-video"
    filename = sanitize_filename(title, ext)
    return result_path, filename, media_type


@app.get("/health")
async def health():
    return {
        "ok": True,
        "ytdlp": yt_dlp.version.__version__,
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "deno": bool(shutil.which("deno")),
        "cookies": has_cookies_configured(),
        "maxDurationSec": MAX_DURATION_SEC,
    }


@app.post("/info")
async def info_endpoint(body: InfoRequest, request: Request):
    check_auth(request)
    url = validate_public_url(body.url)
    try:
        return await asyncio.to_thread(extract_metadata, url)
    except HTTPException:
        raise
    except Exception as exc:
        raise classify_ytdlp_error(exc) from exc


@app.get("/download")
async def download_endpoint(
    request: Request,
    url: str = Query(..., min_length=8),
    format: Optional[str] = Query("mp4_720"),
):
    check_auth(request)
    clean_url = validate_public_url(url)
    fmt_id = (format or "mp4_720").strip()
    if fmt_id not in ("mp4_1080", "mp4_720", "mp4_480", "mp4_360", "mp4_best", "mp3_192"):
        raise HTTPException(status_code=400, detail="Format tidak didukung.")

    work_dir = Path(tempfile.mkdtemp(prefix="meteor-dl-"))
    try:
        async with download_semaphore:
            file_path, filename, media_type = await asyncio.to_thread(
                run_download, clean_url, fmt_id, work_dir
            )
    except HTTPException:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise
    except Exception as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise classify_ytdlp_error(exc) from exc

    encoded = quote(filename)
    headers = {
        "Content-Disposition": f"attachment; filename=\"meteor.{file_path.suffix.lstrip('.')}\"; filename*=UTF-8''{encoded}",
        "Cache-Control": "no-store",
    }
    return FileResponse(
        path=str(file_path),
        media_type=media_type,
        headers=headers,
        background=BackgroundTask(shutil.rmtree, work_dir, True),
    )
