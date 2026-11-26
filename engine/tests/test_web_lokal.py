"""What: unit test untuk server FastAPI + Jinja2 lokal khusus engine dan endpoint streaming media
Why: menjamin antarmuka lokal membaca vault dari disk, mendukung HTTP 206, dan aman dari path traversal"""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from inti_engine.web_lokal.app import buat_aplikasi_lokal


def _siapkan_vault_contoh(akar: Path) -> Path:
    """What: buat satu contoh folder reel MP4 dan satu folder carousel dalam temp vault
    Why: menyediakan fixture disk yang bersih tanpa menyentuh arsip produksi asli"""
    reel_dir = akar / "instagram" / "2026-04_1799"
    reel_dir.mkdir(parents=True, exist_ok=True)
    (reel_dir / "media.mp4").write_bytes(b"0123456789ABCDEF")
    (reel_dir / "thumb.jpg").write_bytes(b"THUMB")
    (reel_dir / "meta.json").write_text(
        json.dumps(
            {
                "platform": "instagram",
                "konten_eksternal_id": "1799",
                "konten_format": "reel",
                "konten_permalink": "https://www.instagram.com/reels/DXesdsuEyyW/",
                "konten_terbit_pada": "2026-04-23T15:42:00+00:00",
                "risalah_kode": "0034",
                "konten_judul_caption": "Pesan Untuk Mereka INTI 0034.4",
                "metrik": {"views": 120, "likes": 14, "comments_count": 2, "saves": 5},
            }
        ),
        encoding="utf-8",
    )

    car_dir = akar / "instagram" / "2026-03_car1"
    car_dir.mkdir(parents=True, exist_ok=True)
    (car_dir / "slide_01.jpg").write_bytes(b"SLIDE1")
    (car_dir / "slide_02.jpg").write_bytes(b"SLIDE2")
    (car_dir / "meta.json").write_text(
        json.dumps(
            {
                "platform": "instagram",
                "konten_eksternal_id": "car1",
                "konten_format": "carousel",
                "konten_terbit_pada": "2026-03-10T10:00:00+00:00",
                "konten_judul_caption": "Carousel Arsip Uji",
                "metrik": {"views": 50, "likes": 3},
            }
        ),
        encoding="utf-8",
    )
    return akar


def test_health_dan_beranda_jinja(tmp_path: Path) -> None:
    """What: verifikasi endpoint /api/health, /api/arsip, dan HTML Jinja2 / merender kedua kartu arsip
    Why: memastikan UI engine lokal berjalan penuh tanpa ketergantungan Next.js maupun MongoDB"""
    vault = _siapkan_vault_contoh(tmp_path)
    client = TestClient(buat_aplikasi_lokal(vault_root=vault))

    r_sehat = client.get("/api/health")
    assert r_sehat.status_code == 200
    assert r_sehat.json()["mode"] == "engine_lokal"

    r_arsip = client.get("/api/arsip?q=0034")
    assert r_arsip.status_code == 200
    assert r_arsip.json()["ringkasan"]["total_cocok"] == 1
    assert r_arsip.json()["items"][0]["konten_eksternal_id"] == "1799"

    r_html = client.get("/")
    assert r_html.status_code == 200
    assert "INTI Engine - Vault Arsip Lokal" in r_html.text
    assert "Pesan Untuk Mereka INTI 0034.4" in r_html.text
    assert "Carousel Arsip Uji" in r_html.text


def test_streaming_range_dan_proteksi_path_traversal(tmp_path: Path) -> None:
    """What: verifikasi HTTP 206 Partial Content pada streaming MP4 dan penolakan path traversal
    Why: timeline pemutar video HTML5 harus bisa digeser aman tanpa membuka akses berkas di luar vault"""
    vault = _siapkan_vault_contoh(tmp_path)
    client = TestClient(buat_aplikasi_lokal(vault_root=vault))

    r_full = client.get("/media/instagram/2026-04_1799/media.mp4")
    assert r_full.status_code == 200
    assert r_full.content == b"0123456789ABCDEF"

    r_range = client.get(
        "/media/instagram/2026-04_1799/media.mp4",
        headers={"Range": "bytes=2-5"},
    )
    assert r_range.status_code == 206
    assert r_range.headers["content-range"] == "bytes 2-5/16"
    assert r_range.content == b"2345"

    r_jahat = client.get("/media/instagram/..%2F..%2Fetc/passwd")
    assert r_jahat.status_code in {400, 404}
