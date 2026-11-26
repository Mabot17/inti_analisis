"""What: pembaca data lokal Media Vault (meta.json, video MP4, carousel slide, thumbnail) langsung dari disk
Why: menyediakan sumber data cepat dan offline-first bagi server FastAPI engine tanpa wajib menanyakan Atlas"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from inti_engine.core.config import VAULT_FOLDER

RE_SEGMEN_AMAN = re.compile(r"^[A-Za-z0-9_.-]+$")
EKSTENSI_VIDEO = (".mp4", ".mov", ".webm", ".mkv")
EKSTENSI_GAMBAR = (".jpg", ".jpeg", ".png", ".webp")


def _deteksi_berkas_folder(folder: Path) -> dict[str, Any]:
    """What: inventarisasi berkas utama, thumbnail, slide carousel, serta total byte dalam satu folder konten
    Why: menyajikan kartu video/carousel yang akurat langsung dari berkas fisik di engine/arsip/vault/"""
    slide_list = sorted(
        p.name
        for p in folder.iterdir()
        if p.is_file()
        and p.name.startswith("slide_")
        and p.suffix.lower() in (*EKSTENSI_VIDEO, *EKSTENSI_GAMBAR)
    )

    thumb_nama = ""
    for kandidat in ("thumb.jpg", "thumb.png", "thumb.webp"):
        if (folder / kandidat).is_file():
            thumb_nama = kandidat
            break

    berkas_utama = ""
    if slide_list:
        berkas_utama = slide_list[0]
    else:
        for ext in (*EKSTENSI_VIDEO, *EKSTENSI_GAMBAR):
            kandidat = folder / f"media{ext}"
            if kandidat.is_file():
                berkas_utama = kandidat.name
                break
        if not berkas_utama:
            lainnya = sorted(
                p.name
                for p in folder.iterdir()
                if p.is_file()
                and p.name not in {"meta.json", thumb_nama}
                and p.suffix.lower() in (*EKSTENSI_VIDEO, *EKSTENSI_GAMBAR)
            )
            if lainnya:
                berkas_utama = lainnya[0]

    target_hitung = slide_list if slide_list else ([berkas_utama] if berkas_utama else [])
    ukuran_bytes = sum(
        (folder / nama).stat().st_size for nama in target_hitung if (folder / nama).is_file()
    )

    return {
        "nama_berkas_utama": berkas_utama,
        "thumb_berkas": thumb_nama,
        "slide_berkas": slide_list,
        "ukuran_bytes": ukuran_bytes,
        "adalah_video": Path(berkas_utama).suffix.lower() in EKSTENSI_VIDEO if berkas_utama else False,
    }


def muat_item_vault(
    vault_root: Path = VAULT_FOLDER,
    platform: str = "semua",
    format_konten: str = "semua",
    q: str = "",
    urut: str = "terbaru",
) -> dict[str, Any]:
    """What: pindai seluruh item arsip di disk dengan filter platform, format, kata kunci, dan urutan
    Why: menjadi sumber data terpadu untuk halaman HTML Jinja2 maupun endpoint JSON /api/arsip"""
    items: list[dict[str, Any]] = []
    semua_platform: set[str] = set()
    semua_format: set[str] = set()
    total_bytes_global = 0

    if vault_root.is_dir():
        for plat_dir in sorted(p for p in vault_root.iterdir() if p.is_dir()):
            plat_nama = plat_dir.name
            semua_platform.add(plat_nama)
            for item_dir in sorted(d for d in plat_dir.iterdir() if d.is_dir()):
                berkas_info = _deteksi_berkas_folder(item_dir)
                if not berkas_info["nama_berkas_utama"] and not berkas_info["thumb_berkas"]:
                    continue

                meta_path = item_dir / "meta.json"
                meta: dict[str, Any] = {}
                if meta_path.is_file():
                    try:
                        meta = json.loads(meta_path.read_text(encoding="utf-8"))
                    except (OSError, json.JSONDecodeError):
                        meta = {}

                format_item = str(
                    meta.get("konten_format")
                    or (
                        "carousel"
                        if len(berkas_info["slide_berkas"]) > 1
                        else ("reel" if berkas_info["adalah_video"] else "image")
                    )
                )
                semua_format.add(format_item)
                total_bytes_global += berkas_info["ukuran_bytes"]

                metrik = meta.get("metrik") or {}
                eksternal_id = str(meta.get("konten_eksternal_id") or item_dir.name)
                caption = str(meta.get("konten_judul_caption") or "")
                risalah = meta.get("risalah_kode")
                terbit = str(meta.get("konten_terbit_pada") or "")

                if platform != "semua" and plat_nama != platform:
                    continue
                if format_konten != "semua" and format_item != format_konten:
                    continue
                if q:
                    kunci = q.strip().lower()
                    cocok_teks = (
                        kunci in caption.lower()
                        or kunci in eksternal_id.lower()
                        or kunci in item_dir.name.lower()
                        or (risalah is not None and kunci in str(risalah).lower())
                    )
                    if not cocok_teks:
                        continue

                media_url = (
                    f"/media/{plat_nama}/{item_dir.name}/{berkas_info['nama_berkas_utama']}"
                    if berkas_info["nama_berkas_utama"]
                    else ""
                )
                thumb_url = (
                    f"/media/{plat_nama}/{item_dir.name}/{berkas_info['thumb_berkas']}"
                    if berkas_info["thumb_berkas"]
                    else ""
                )
                slide_urls = [
                    f"/media/{plat_nama}/{item_dir.name}/{s}" for s in berkas_info["slide_berkas"]
                ]

                items.append(
                    {
                        "platform": plat_nama,
                        "nama_folder": item_dir.name,
                        "konten_eksternal_id": eksternal_id,
                        "konten_format": format_item,
                        "konten_permalink": str(meta.get("konten_permalink") or ""),
                        "konten_terbit_pada": terbit,
                        "konten_terbit_ringkas": terbit[:16].replace("T", " ") if terbit else item_dir.name[:7],
                        "risalah_kode": risalah,
                        "caption": caption or "(Tanpa caption)",
                        "views": int(metrik.get("views") or 0),
                        "likes": int(metrik.get("likes") or 0),
                        "comments_count": int(metrik.get("comments_count") or 0),
                        "saves": int(metrik.get("saves") or 0),
                        "ukuran_bytes": berkas_info["ukuran_bytes"],
                        "ukuran_label": format_ukuran_bytes(berkas_info["ukuran_bytes"]),
                        "adalah_video": berkas_info["adalah_video"],
                        "nama_berkas_utama": berkas_info["nama_berkas_utama"],
                        "media_url": media_url,
                        "thumb_url": thumb_url,
                        "slide_urls": slide_urls,
                    }
                )

    if urut == "views":
        items.sort(key=lambda x: (x["views"], x["konten_terbit_pada"]), reverse=True)
    elif urut == "likes":
        items.sort(key=lambda x: (x["likes"], x["konten_terbit_pada"]), reverse=True)
    elif urut == "ukuran":
        items.sort(key=lambda x: (x["ukuran_bytes"], x["konten_terbit_pada"]), reverse=True)
    else:
        items.sort(key=lambda x: (x["konten_terbit_pada"], x["nama_folder"]), reverse=True)

    return {
        "items": items,
        "ringkasan": {
            "total_cocok": len(items),
            "total_bytes_semua": total_bytes_global,
            "total_ukuran_semua": format_ukuran_bytes(total_bytes_global),
            "daftar_platform": sorted(semua_platform),
            "daftar_format": sorted(semua_format),
            "vault_root": str(vault_root),
        },
    }


def format_ukuran_bytes(nilai: int) -> str:
    """What: ubah angka byte menjadi teks ukuran KB/MB/GB yang mudah dibaca di kartu UI
    Why: menjaga format tampilan ukuran seragam antara API dan template Jinja2"""
    if nilai <= 0:
        return "0 KB"
    if nilai < 1024 * 1024:
        return f"{nilai / 1024:.0f} KB"
    if nilai < 1024 * 1024 * 1024:
        return f"{nilai / (1024 * 1024):.2f} MB"
    return f"{nilai / (1024 * 1024 * 1024):.2f} GB"


def cari_berkas_vault(
    platform: str,
    folder: str,
    berkas: str,
    vault_root: Path = VAULT_FOLDER,
) -> Path | None:
    """What: validasi segmen jalur URL dan kembalikan Path berkas aman di dalam vault_root
    Why: mencegah path traversal ketika FastAPI melayani streaming MP4 dan gambar lokal"""
    for segmen in (platform, folder, berkas):
        if not segmen or segmen in {".", ".."} or ".." in segmen or not RE_SEGMEN_AMAN.match(segmen):
            raise ValueError("Segmen jalur berkas tidak valid")

    akar_aman = vault_root.resolve()
    target = (akar_aman / platform / folder / berkas).resolve()
    if not target.is_relative_to(akar_aman) or not target.is_file():
        return None
    return target
