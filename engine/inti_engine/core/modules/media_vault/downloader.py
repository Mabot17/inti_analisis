"""What: pengunduh media konten IG dua lapis (Graph API resmi + fallback yt-dlp) ke vault lokal terstruktur
Why: Meta menyembunyikan media_url untuk Reels ber-musik sehingga butuh yt-dlp agar arsip konten 100% utuh"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

import httpx
from pymongo.database import Database

from inti_engine.core.config import VAULT_FOLDER
from inti_engine.database import simpan_status_arsip_media

VAULT_ROOT = VAULT_FOLDER
RE_AMAN = re.compile(r"[^A-Za-z0-9_-]+")
RE_EKST_MEDIA = re.compile(r"\.(mp4|mov|webm|jpg|jpeg|png|webp)(?:$|\?)", re.IGNORECASE)


def deteksi_platform_dari_url(url: str) -> str:
    """What: kenali asal platform media dari domain tautan (Instagram, TikTok, YouTube, Facebook, atau umum)
    Why: menata arsip lintas platform ke subfolder vault yang seragam secara otomatis"""
    rendah = url.lower()
    if "instagram.com" in rendah or "instagr.am" in rendah:
        return "instagram"
    if "tiktok.com" in rendah:
        return "tiktok"
    if "youtube.com" in rendah or "youtu.be" in rendah:
        return "youtube"
    if "facebook.com" in rendah or "fb.watch" in rendah or "fb.com" in rendah:
        return "facebook"
    return "lintas_platform"


def ekstrak_id_dari_url(url: str) -> str:
    """What: ambil pengenal unik ringkas dari tautan postingan IG/TikTok/YouTube/FB atau hash URL
    Why: mencegah duplikasi folder saat tautan yang sama diunduh ulang lintas sesi"""
    pola_list = (
        r"instagram\.com/(?:reels?|reel|p|tv)/([A-Za-z0-9_-]+)",
        r"youtu\.be/([A-Za-z0-9_-]+)",
        r"youtube\.com/(?:shorts|embed)/([A-Za-z0-9_-]+)",
        r"[?&]v=([A-Za-z0-9_-]+)",
        r"tiktok\.com/.*/video/(\d+)",
        r"facebook\.com/.*/videos/(\d+)",
        r"facebook\.com/reel/(\d+)",
    )
    for pola in pola_list:
        m = re.search(pola, url)
        if m:
            return RE_AMAN.sub("_", m.group(1))
    return hashlib.sha1(url.strip().encode("utf-8")).hexdigest()[:12]


def buat_nama_folder(doc: dict[str, Any]) -> str:
    """What: susun nama folder lokal deterministik berpola YYYY-MM_<konten_id> yang aman lintas OS
    Why: menjaga berkas media terkelompok rapi per bulan terbit dan bebas karakter terlarang Windows"""
    terbit = doc.get("konten_terbit_pada")
    ym = "arsip"
    if isinstance(terbit, datetime):
        ym = terbit.strftime("%Y-%m")
    elif isinstance(terbit, str) and len(terbit) >= 7:
        ym = terbit[:7]
    kid = RE_AMAN.sub("_", str(doc.get("konten_eksternal_id") or "tanpa_id"))
    return f"{ym}_{kid}"


def hitung_sha256(berkas: Path) -> str:
    """What: hitung hash SHA-256 berkas media secara streaming per chunk
    Why: menyediakan sidik jari berkas untuk anti-duplikasi saat arsip diproses ulang"""
    h = hashlib.sha256()
    with berkas.open("rb") as f:
        while True:
            potong = f.read(65536)
            if not potong:
                break
            h.update(potong)
    return h.hexdigest()


def unduh_berkas_http(
    url: str,
    tujuan: Path,
    http_client: httpx.Client | None = None,
) -> Path:
    """What: unduh berkas biner (video, gambar, atau thumbnail) lewat HTTP streaming ke tujuan
    Why: hemat memori untuk video berdurasi panjang dan mendukung injeksi MockTransport saat pengujian"""
    tujuan.parent.mkdir(parents=True, exist_ok=True)
    sementara = tujuan.with_suffix(tujuan.suffix + ".part")
    client_milik_sendiri = http_client is None
    client = http_client or httpx.Client(timeout=60.0, follow_redirects=True)
    try:
        with client.stream("GET", url) as resp:
            resp.raise_for_status()
            with sementara.open("wb") as out:
                for chunk in resp.iter_bytes():
                    out.write(chunk)
        sementara.replace(tujuan)
        return tujuan
    finally:
        if sementara.exists():
            sementara.unlink(missing_ok=True)
        if client_milik_sendiri:
            client.close()


def cari_ffmpeg_exe() -> str | None:
    """What: temukan lokasi executable ffmpeg di PATH sistem atau paket Python imageio-ffmpeg
    Why: YouTube Shorts/DASH memisahkan stream video dan audio sehingga yt-dlp butuh ffmpeg untuk muxing MP4"""
    sistem = shutil.which("ffmpeg")
    if sistem:
        return sistem
    try:
        import imageio_ffmpeg

        jalur = imageio_ffmpeg.get_ffmpeg_exe()
        if jalur and Path(jalur).is_file():
            return jalur
    except Exception:
        return None
    return None


def _susun_opsi_yt_dlp(pola_output: str, ambil_thumb: bool = False) -> dict[str, Any]:
    """What: rakit kamus konfigurasi yt-dlp lintas platform beserta lokasi ffmpeg dan runtime Node bila tersedia
    Why: menyatukan pengaturan format bv*+ba/b sehingga YouTube, TikTok, FB, dan IG tidak gagal Requested format"""
    ffmpeg_exe = cari_ffmpeg_exe()
    opsi: dict[str, Any] = {
        "outtmpl": pola_output,
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "retries": 2,
    }
    if ambil_thumb:
        opsi["writethumbnail"] = True

    if ffmpeg_exe:
        opsi["format"] = "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b[ext=mp4]/b"
        opsi["merge_output_format"] = "mp4"
        opsi["ffmpeg_location"] = ffmpeg_exe
    else:
        opsi["format"] = "bv*+ba/b/best"

    node_exe = shutil.which("node")
    if node_exe:
        opsi["js_runtimes"] = {"node": {"path": node_exe}}
    return opsi


def _jalankan_yt_dlp(
    tautan: str,
    folder_tujuan: Path,
    nama_dasar: str = "media",
    ambil_thumb: bool = False,
) -> tuple[Path, dict[str, Any]]:
    """What: unduh media beserta metadata lewat yt-dlp dan tentukan berkas hasil utama yang sudah termux
    Why: menghapus duplikasi logika antara fallback IG dan pengunduh tautan lintas platform"""
    import yt_dlp

    folder_tujuan.mkdir(parents=True, exist_ok=True)
    pola_output = str(folder_tujuan / f"{nama_dasar}.%(ext)s")
    opsi = _susun_opsi_yt_dlp(pola_output, ambil_thumb=ambil_thumb)

    with yt_dlp.YoutubeDL(opsi) as ydl:
        info = ydl.extract_info(tautan, download=True) or {}
        for ext_prioritas in (".mp4", ".mkv", ".mov", ".webm"):
            calon_merged = folder_tujuan / f"{nama_dasar}{ext_prioritas}"
            if calon_merged.is_file() and calon_merged.stat().st_size > 0:
                return calon_merged, info
        disiapkan = Path(ydl.prepare_filename(info))
        if disiapkan.is_file() and disiapkan.stat().st_size > 0:
            return disiapkan, info

    urutan_ext = {".mp4": 0, ".mkv": 1, ".mov": 2, ".webm": 3, ".jpg": 4, ".png": 5, ".webp": 6}
    kandidat = sorted(
        (
            p
            for p in folder_tujuan.glob(f"{nama_dasar}.*")
            if p.is_file() and not p.name.endswith(".part") and p.suffix.lower() in urutan_ext
        ),
        key=lambda p: urutan_ext.get(p.suffix.lower(), 99),
    )
    if not kandidat:
        raise RuntimeError(f"yt-dlp selesai tetapi berkas output tidak ditemukan untuk {tautan}")
    return kandidat[0], info


def unduh_via_yt_dlp(permalink: str, folder_tujuan: Path, nama_dasar: str = "media") -> Path:
    """What: unduh video Reels/Post memakai yt-dlp ketika media_url tidak disediakan oleh Graph API
    Why: tetap bisa mengarsipkan video ber-musik milik akun sendiri secara lokal tanpa error"""
    berkas, _ = _jalankan_yt_dlp(permalink, folder_tujuan, nama_dasar=nama_dasar, ambil_thumb=False)
    return berkas


def _tulis_meta_json(folder: Path, doc: dict[str, Any]) -> None:
    """What: simpan salinan metadata ringkas konten di samping berkas video/gambar lokal
    Why: membuat setiap folder vault berdiri sendiri dan tetap terbaca walau sedang offline tanpa DB"""
    terbit = doc.get("konten_terbit_pada")
    terbit_iso = terbit.isoformat() if isinstance(terbit, datetime) else str(terbit or "")
    payload = {
        "platform": doc.get("platform"),
        "konten_eksternal_id": doc.get("konten_eksternal_id"),
        "konten_format": doc.get("konten_format"),
        "konten_permalink": doc.get("konten_permalink"),
        "konten_terbit_pada": terbit_iso,
        "risalah_kode": doc.get("risalah_kode"),
        "konten_judul_caption": doc.get("konten_judul_caption"),
        "metrik": {
            "views": doc.get("views", 0),
            "reach": doc.get("reach", 0),
            "likes": doc.get("likes", 0),
            "comments_count": doc.get("comments_count", 0),
            "shares": doc.get("shares", 0),
            "saves": doc.get("saves", 0),
        },
    }
    (folder / "meta.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def arsipkan_satu_konten(
    db: Database,
    doc: dict[str, Any],
    vault_root: Path = VAULT_ROOT,
    http_client: httpx.Client | None = None,
    yt_dlp_fn: Callable[[str, Path], Path] | None = None,
) -> dict[str, Any]:
    """What: unduh media utama, slide carousel, thumbnail, dan meta.json satu postingan ke vault lokal
    Why: berjalan idempoten sehingga konten yang berkas lokalnya sudah ada langsung dilewati tanpa unduh ulang"""
    platform = str(doc.get("platform") or "instagram")
    eksternal_id = str(doc.get("konten_eksternal_id") or "")
    nama_folder = buat_nama_folder(doc)
    folder = vault_root / platform / nama_folder

    arsip_lama = doc.get("arsip_media") or {}
    if arsip_lama.get("status") == "tersimpan" and arsip_lama.get("nama_berkas_utama"):
        berkas_cek = folder / str(arsip_lama["nama_berkas_utama"])
        if berkas_cek.is_file() and berkas_cek.stat().st_size > 0:
            return {"konten_eksternal_id": eksternal_id, "status": "dilewati", "folder": nama_folder}

    folder.mkdir(parents=True, exist_ok=True)
    thumb_berkas = ""
    thumb_url = str(doc.get("thumbnail_url") or "").strip()
    if thumb_url:
        try:
            t_path = unduh_berkas_http(thumb_url, folder / "thumb.jpg", http_client=http_client)
            thumb_berkas = t_path.name
        except Exception:
            thumb_berkas = ""

    children = doc.get("children_media") or []
    media_url = str(doc.get("media_url") or "").strip()
    permalink = str(doc.get("konten_permalink") or "").strip()
    format_konten = str(doc.get("konten_format") or "reel")

    slide_berkas: list[str] = []
    berkas_utama: Path | None = None
    metode = "graph_api"

    if children:
        for idx, slide in enumerate(children, start=1):
            s_url = str(slide.get("media_url") or slide.get("thumbnail_url") or "").strip()
            if not s_url:
                continue
            ext = "mp4" if str(slide.get("media_type") or "").upper() == "VIDEO" else "jpg"
            s_path = unduh_berkas_http(
                s_url,
                folder / f"slide_{idx:02d}.{ext}",
                http_client=http_client,
            )
            slide_berkas.append(s_path.name)
        if slide_berkas:
            berkas_utama = folder / slide_berkas[0]
    elif media_url:
        ext = "jpg" if format_konten == "image" else "mp4"
        berkas_utama = unduh_berkas_http(
            media_url,
            folder / f"media.{ext}",
            http_client=http_client,
        )
    elif permalink:
        metode = "yt_dlp"
        unduh_fn = yt_dlp_fn or (lambda link, fdir: unduh_via_yt_dlp(link, fdir, "media"))
        berkas_utama = unduh_fn(permalink, folder)
    else:
        raise ValueError(f"Tidak ada media_url maupun permalink untuk konten {eksternal_id}")

    if not berkas_utama or not berkas_utama.is_file():
        raise RuntimeError(f"Berkas utama gagal dibuat untuk konten {eksternal_id}")

    _tulis_meta_json(folder, doc)
    ukuran_total = sum(
        (folder / nama).stat().st_size
        for nama in ([berkas_utama.name] if not slide_berkas else slide_berkas)
        if (folder / nama).is_file()
    )

    arsip_meta = {
        "status": "tersimpan",
        "metode": metode,
        "nama_folder": nama_folder,
        "nama_berkas_utama": berkas_utama.name,
        "thumb_berkas": thumb_berkas,
        "slide_berkas": slide_berkas,
        "jumlah_slide": len(slide_berkas) if slide_berkas else 1,
        "ukuran_bytes": ukuran_total,
        "sha256": hitung_sha256(berkas_utama),
        "jalur_lokal": str(folder),
        "diarsip_pada": datetime.now(timezone.utc),
    }
    simpan_status_arsip_media(db, platform, eksternal_id, arsip_meta)
    return {
        "konten_eksternal_id": eksternal_id,
        "status": "tersimpan",
        "metode": metode,
        "ukuran_bytes": ukuran_total,
        "berkas": berkas_utama.name,
    }


def arsipkan_koleksi(
    db: Database,
    platform: str = "semua",
    limit: int = 0,
    konten_id: str | None = None,
    jeda_detik: float = 1.5,
    vault_root: Path = VAULT_ROOT,
) -> dict[str, Any]:
    """What: jalankan pengarsipan massal dari daftar konten_posts dengan jeda aman dan penanganan gagal per item
    Why: ketika limit<=0 semua konten yang belum terarsip diunduh menyeluruh untuk bank data lokal lintas platform"""
    query: dict[str, Any] = {}
    if platform and platform != "semua":
        query["platform"] = platform
    if konten_id:
        query["konten_eksternal_id"] = str(konten_id)

    cursor = db["konten_posts"].find(query).sort("konten_terbit_pada", -1)
    if limit and limit > 0:
        cursor = cursor.limit(limit)
    kandidat = list(cursor)

    ringkasan: dict[str, Any] = {
        "platform": platform or "semua",
        "diproses": 0,
        "tersimpan": 0,
        "dilewati": 0,
        "gagal": 0,
        "detail_gagal": [],
    }

    with httpx.Client(timeout=60.0, follow_redirects=True) as client:
        for idx, doc in enumerate(kandidat):
            ringkasan["diproses"] += 1
            plat_doc = str(doc.get("platform") or platform or "instagram")
            try:
                hasil = arsipkan_satu_konten(
                    db,
                    doc,
                    vault_root=vault_root,
                    http_client=client,
                )
                if hasil["status"] == "dilewati":
                    ringkasan["dilewati"] += 1
                else:
                    ringkasan["tersimpan"] += 1
                    if idx < len(kandidat) - 1 and jeda_detik > 0:
                        time.sleep(jeda_detik)
            except Exception as exc:
                ringkasan["gagal"] += 1
                ringkasan["detail_gagal"].append(
                    {"id": doc.get("konten_eksternal_id"), "pesan": str(exc)[:180]}
                )
                simpan_status_arsip_media(
                    db,
                    plat_doc,
                    str(doc.get("konten_eksternal_id") or ""),
                    {
                        "status": "gagal",
                        "pesan_error": str(exc)[:240],
                        "diperbarui_pada": datetime.now(timezone.utc),
                    },
                )

    return ringkasan


def arsipkan_dari_url(
    url: str,
    db: Database | None = None,
    platform: str | None = None,
    vault_root: Path = VAULT_ROOT,
    http_client: httpx.Client | None = None,
    yt_dlp_fn: Callable[[str, Path], Path] | None = None,
) -> dict[str, Any]:
    """What: unduh langsung satu tautan media (IG/TikTok/YouTube/FB/URL langsung) ke arsip lokal dan catat ke DB
    Why: memungkinkan engine mengarsipkan link eksternal mana pun untuk kebutuhan distribusi lintas platform"""
    tautan = url.strip()
    if not tautan:
        raise ValueError("URL tidak boleh kosong")

    plat = (
        deteksi_platform_dari_url(tautan)
        if not platform or platform in ("semua", "auto")
        else platform
    )
    kode_id = ekstrak_id_dari_url(tautan)

    if db is not None:
        cocok = db["konten_posts"].find_one(
            {
                "$or": [
                    {"konten_permalink": tautan},
                    {"konten_permalink": {"$regex": re.escape(kode_id)}},
                    {"konten_eksternal_id": kode_id},
                ]
            }
        )
        if cocok:
            return arsipkan_satu_konten(
                db,
                cocok,
                vault_root=vault_root,
                http_client=http_client,
                yt_dlp_fn=yt_dlp_fn,
            )

    sekarang = datetime.now(timezone.utc)
    nama_folder = f"{sekarang.strftime('%Y-%m')}_{kode_id}"
    folder = vault_root / plat / nama_folder
    folder.mkdir(parents=True, exist_ok=True)

    meta_info: dict[str, Any] = {}
    berkas_utama: Path
    metode = "yt_dlp"
    m_ext = RE_EKST_MEDIA.search(tautan)

    if m_ext and yt_dlp_fn is None:
        metode = "http_langsung"
        ext = m_ext.group(1).lower()
        berkas_utama = unduh_berkas_http(tautan, folder / f"media.{ext}", http_client=http_client)
    elif yt_dlp_fn is not None:
        berkas_utama = yt_dlp_fn(tautan, folder)
    else:
        berkas_utama, meta_info = _jalankan_yt_dlp(
            tautan,
            folder,
            nama_dasar="media",
            ambil_thumb=True,
        )

    thumb_berkas = ""
    for kandidat_thumb in sorted(folder.glob("media.*")):
        if kandidat_thumb != berkas_utama and kandidat_thumb.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}:
            tujuan_thumb = folder / "thumb.jpg"
            if kandidat_thumb != tujuan_thumb:
                kandidat_thumb.replace(tujuan_thumb)
            thumb_berkas = tujuan_thumb.name
            break

    judul = str(meta_info.get("title") or meta_info.get("description") or tautan)[:1000]
    terbit_str = str(meta_info.get("upload_date") or "")
    terbit_pada = sekarang
    if len(terbit_str) == 8 and terbit_str.isdigit():
        terbit_pada = datetime.strptime(terbit_str, "%Y%m%d").replace(tzinfo=timezone.utc)
        nama_folder_baru = f"{terbit_pada.strftime('%Y-%m')}_{kode_id}"
        if nama_folder_baru != nama_folder:
            folder_baru = vault_root / plat / nama_folder_baru
            if not folder_baru.exists():
                folder.rename(folder_baru)
                folder = folder_baru
                nama_folder = nama_folder_baru
                berkas_utama = folder / berkas_utama.name

    konten_format = "image" if berkas_utama.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"} else (
        "reel" if plat == "instagram" else ("short" if plat in {"youtube", "tiktok"} else "video")
    )
    dokumen_meta = {
        "platform": plat,
        "konten_eksternal_id": kode_id,
        "konten_format": konten_format,
        "konten_permalink": tautan,
        "konten_terbit_pada": terbit_pada,
        "konten_judul_caption": judul,
        "risalah_kode": None,
        "views": int(meta_info.get("view_count") or 0),
        "likes": int(meta_info.get("like_count") or 0),
        "comments_count": int(meta_info.get("comment_count") or 0),
        "saves": 0,
        "shares": 0,
        "reach": 0,
    }
    _tulis_meta_json(folder, dokumen_meta)
    ukuran = berkas_utama.stat().st_size
    arsip_meta = {
        "status": "tersimpan",
        "metode": metode,
        "nama_folder": nama_folder,
        "nama_berkas_utama": berkas_utama.name,
        "thumb_berkas": thumb_berkas,
        "slide_berkas": [],
        "jumlah_slide": 1,
        "ukuran_bytes": ukuran,
        "sha256": hitung_sha256(berkas_utama),
        "jalur_lokal": str(folder),
        "diarsip_pada": sekarang,
    }

    if db is not None:
        db["konten_posts"].update_one(
            {"platform": plat, "konten_eksternal_id": kode_id},
            {
                "$set": {
                    **dokumen_meta,
                    "arsip_media": arsip_meta,
                    "diperbarui_pada": sekarang,
                },
                "$setOnInsert": {
                    "konten_id": int(sekarang.timestamp() * 1000) % 2_000_000_000,
                    "akun_eksternal_id": str(meta_info.get("uploader_id") or plat),
                    "sumber_produksi": "manual",
                    "dibuat_pada": sekarang,
                },
            },
            upsert=True,
        )

    return {
        "platform": plat,
        "konten_eksternal_id": kode_id,
        "status": "tersimpan",
        "metode": metode,
        "ukuran_bytes": ukuran,
        "berkas": berkas_utama.name,
        "jalur_lokal": str(folder),
    }


def arsipkan_daftar_url(
    daftar_url: list[str],
    db: Database | None = None,
    platform: str | None = None,
    jeda_detik: float = 1.5,
    vault_root: Path = VAULT_ROOT,
) -> dict[str, Any]:
    """What: unduh sekumpulan tautan lintas platform ke Media Vault lokal secara berurutan
    Why: memungkinkan pengarsipan massal link eksternal baik dari argumen CLI maupun berkas teks"""
    ringkasan: dict[str, Any] = {
        "mode": "url_langsung",
        "diproses": 0,
        "tersimpan": 0,
        "dilewati": 0,
        "gagal": 0,
        "hasil": [],
        "detail_gagal": [],
    }
    bersih = [u.strip() for u in daftar_url if u and u.strip() and not u.strip().startswith("#")]
    with httpx.Client(timeout=60.0, follow_redirects=True) as client:
        for idx, tautan in enumerate(bersih):
            ringkasan["diproses"] += 1
            try:
                hasil = arsipkan_dari_url(
                    tautan,
                    db=db,
                    platform=platform,
                    vault_root=vault_root,
                    http_client=client,
                )
                ringkasan["hasil"].append(hasil)
                if hasil["status"] == "dilewati":
                    ringkasan["dilewati"] += 1
                else:
                    ringkasan["tersimpan"] += 1
                    if idx < len(bersih) - 1 and jeda_detik > 0:
                        time.sleep(jeda_detik)
            except Exception as exc:
                ringkasan["gagal"] += 1
                ringkasan["detail_gagal"].append({"url": tautan, "pesan": str(exc)[:180]})
    return ringkasan
