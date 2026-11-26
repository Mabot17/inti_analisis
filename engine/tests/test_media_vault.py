"""What: unit test pengunduh media vault (Graph API, fallback yt-dlp, carousel, dan idempotensi skip)
Why: menjamin arsip berkas biner dan pencatatan arsip_media MongoDB berjalan benar tanpa butuh jaringan"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx

from inti_engine.core.modules.media_vault.downloader import (
    arsipkan_dari_url,
    arsipkan_koleksi,
    arsipkan_satu_konten,
    deteksi_platform_dari_url,
    ekstrak_id_dari_url,
)


class _FakeKoleksi:
    """What: simulasi koleksi MongoDB di memori untuk pengujian media_vault
    Why: menguji update arsip_media dan skip idempoten tanpa koneksi server"""

    def __init__(self, awal: list[dict[str, Any]] | None = None) -> None:
        self.dokumen = list(awal or [])

    def find(self, query: dict[str, Any]):
        """What: kembalikan cursor sederhana untuk find().sort().limit()
        Why: meniru antarmuka pymongo yang dipakai arsipkan_koleksi"""
        cocok = [d for d in self.dokumen if all(d.get(k) == v for k, v in query.items())]

        class _Cursor:
            def __init__(self, items: list[dict[str, Any]]) -> None:
                self._items = items

            def sort(self, field: str, direction: int):
                self._items.sort(key=lambda x: str(x.get(field) or ""), reverse=(direction < 0))
                return self

            def limit(self, n: int):
                return self._items[:n]

            def __iter__(self):
                return iter(self._items)

        return _Cursor(cocok)

    def update_one(self, filter_q: dict[str, Any], update_q: dict[str, Any], upsert: bool = False) -> None:
        """What: terapkan $set ke dokumen cocok di memori
        Why: memverifikasi arsip_media tertulis lengkap ke konten_posts"""
        for doc in self.dokumen:
            if all(doc.get(k) == v for k, v in filter_q.items()):
                for k, v in (update_q.get("$set") or {}).items():
                    doc[k] = v
                return


class _FakeDb:
    def __init__(self, posts: list[dict[str, Any]]) -> None:
        self._cols = {"konten_posts": _FakeKoleksi(posts)}

    def __getitem__(self, nama: str) -> _FakeKoleksi:
        return self._cols[nama]


def test_arsip_via_graph_api_dan_skip_idempoten(tmp_path: Path) -> None:
    """What: verifikasi unduh media_url + thumbnail_url via httpx lalu skip jika sudah ada di disk
    Why: memastikan arsip ulang aman dijalankan berkali-kali"""

    def handler(request: httpx.Request) -> httpx.Response:
        if "thumb" in str(request.url):
            return httpx.Response(200, content=b"JPG_THUMB_DATA")
        return httpx.Response(200, content=b"MP4_VIDEO_BYTES_123")

    doc = {
        "platform": "instagram",
        "konten_eksternal_id": "1001",
        "konten_format": "reel",
        "konten_terbit_pada": datetime(2026, 4, 23, tzinfo=timezone.utc),
        "konten_permalink": "https://www.instagram.com/reel/ABC/",
        "media_url": "https://cdn.example.com/video.mp4",
        "thumbnail_url": "https://cdn.example.com/thumb.jpg",
        "konten_judul_caption": "Test Reel",
    }
    db = _FakeDb([doc])
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        h1 = arsipkan_satu_konten(db, doc, vault_root=tmp_path, http_client=client)
        h2 = arsipkan_satu_konten(db, doc, vault_root=tmp_path, http_client=client)

    assert h1["status"] == "tersimpan"
    assert h1["metode"] == "graph_api"
    assert h2["status"] == "dilewati"
    folder = tmp_path / "instagram" / "2026-04_1001"
    assert (folder / "media.mp4").read_bytes() == b"MP4_VIDEO_BYTES_123"
    assert (folder / "thumb.jpg").read_bytes() == b"JPG_THUMB_DATA"
    assert (folder / "meta.json").is_file()
    assert doc["arsip_media"]["ukuran_bytes"] == len(b"MP4_VIDEO_BYTES_123")


def test_arsip_fallback_yt_dlp_bila_media_url_kosong(tmp_path: Path) -> None:
    """What: verifikasi fallback yt_dlp_fn dipanggil ketika media_url kosong seperti sample DXesdsuEyyW
    Why: Meta menyembunyikan media_url Reels bermusik sehingga wajib lewat yt-dlp"""
    doc = {
        "platform": "instagram",
        "konten_eksternal_id": "17997733475927725",
        "konten_format": "reel",
        "konten_terbit_pada": datetime(2026, 4, 23, tzinfo=timezone.utc),
        "konten_permalink": "https://www.instagram.com/reel/DXesdsuEyyW/",
        "media_url": "",
        "thumbnail_url": "",
        "konten_judul_caption": "Sample DXesdsuEyyW",
    }
    db = _FakeDb([doc])

    def fake_yt(link: str, folder: Path) -> Path:
        assert "DXesdsuEyyW" in link
        out = folder / "media.mp4"
        out.write_bytes(b"FAKE_REEL_MP4_FROM_YTDLP")
        return out

    h = arsipkan_satu_konten(db, doc, vault_root=tmp_path, yt_dlp_fn=fake_yt)

    assert h["status"] == "tersimpan"
    assert h["metode"] == "yt_dlp"
    assert doc["arsip_media"]["metode"] == "yt_dlp"
    assert doc["arsip_media"]["nama_berkas_utama"] == "media.mp4"


def test_arsip_carousel_multi_slide(tmp_path: Path) -> None:
    """What: verifikasi pengunduhan seluruh slide children_media pada postingan carousel
    Why: menjaga semua gambar slide tersimpan sebagai slide_01.jpg, slide_02.jpg"""

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"SLIDE_BYTES_" + str(request.url).encode()[-5:])

    doc = {
        "platform": "instagram",
        "konten_eksternal_id": "car_77",
        "konten_format": "carousel",
        "konten_terbit_pada": datetime(2026, 5, 1, tzinfo=timezone.utc),
        "children_media": [
            {"id": "s1", "media_type": "IMAGE", "media_url": "https://cdn.example.com/1"},
            {"id": "s2", "media_type": "IMAGE", "media_url": "https://cdn.example.com/2"},
        ],
    }
    db = _FakeDb([doc])
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        h = arsipkan_satu_konten(db, doc, vault_root=tmp_path, http_client=client)

    assert h["status"] == "tersimpan"
    assert doc["arsip_media"]["jumlah_slide"] == 2
    assert doc["arsip_media"]["slide_berkas"] == ["slide_01.jpg", "slide_02.jpg"]


def test_arsip_koleksi_catat_error_per_item(tmp_path: Path) -> None:
    """What: pastikan kegagalan satu post dicatat ke arsip_media.status='gagal' tanpa menghentikan batch
    Why: menjaga stabilitas job arsip ketika satu post terhapus atau dibatasi"""
    doc = {
        "platform": "instagram",
        "konten_eksternal_id": "rusak_1",
        "konten_format": "reel",
        "media_url": "",
        "konten_permalink": "",
    }
    db = _FakeDb([doc])
    ringkasan = arsipkan_koleksi(db, limit=5, jeda_detik=0, vault_root=tmp_path)

    assert ringkasan["gagal"] == 1
    assert doc["arsip_media"]["status"] == "gagal"


def test_arsip_dari_url_lintas_platform(tmp_path: Path) -> None:
    """What: verifikasi deteksi platform otomatis dan pengunduhan langsung dari tautan eksternal TikTok/YouTube/IG
    Why: memenuhi kebutuhan unduhan link lintas platform ke engine/arsip/vault/"""
    assert deteksi_platform_dari_url("https://www.instagram.com/reels/DXesdsuEyyW/") == "instagram"
    assert deteksi_platform_dari_url("https://www.tiktok.com/@intisatu/video/123456") == "tiktok"
    assert deteksi_platform_dari_url("https://youtu.be/abcXYZ99") == "youtube"
    assert ekstrak_id_dari_url("https://www.youtube.com/shorts/Re3JOgzxKQg") == "Re3JOgzxKQg"

    def palsu_yt(url: str, folder: Path) -> Path:
        tujuan = folder / "media.mp4"
        tujuan.write_bytes(b"MP4_CROSS_PLATFORM_" + url.encode("utf-8"))
        return tujuan

    hasil = arsipkan_dari_url(
        "https://www.tiktok.com/@intisatu/video/998877",
        db=None,
        vault_root=tmp_path,
        yt_dlp_fn=palsu_yt,
    )

    assert hasil["platform"] == "tiktok"
    assert hasil["konten_eksternal_id"] == "998877"
    assert hasil["status"] == "tersimpan"
    assert Path(hasil["jalur_lokal"]).joinpath("meta.json").is_file()


def test_arsip_koleksi_semua_platform_tanpa_batas(tmp_path: Path, monkeypatch) -> None:
    """What: pastikan arsipkan_koleksi(platform='semua', limit=0) memproses semua platform tanpa pemotongan limit
    Why: saat engine dijalankan menyeluruh semua tautan dari semua kanal wajib masuk arsip"""

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"OK_MEDIA")

    real_client = httpx.Client
    monkeypatch.setattr(
        "inti_engine.core.modules.media_vault.downloader.httpx.Client",
        lambda **kwargs: real_client(transport=httpx.MockTransport(handler)),
    )

    docs = [
        {
            "platform": "instagram",
            "konten_eksternal_id": "ig_a",
            "konten_format": "image",
            "media_url": "https://cdn.example.com/a.jpg",
        },
        {
            "platform": "tiktok",
            "konten_eksternal_id": "tt_b",
            "konten_format": "short",
            "media_url": "https://cdn.example.com/b.mp4",
        },
    ]
    db = _FakeDb(docs)

    ringkasan = arsipkan_koleksi(db, platform="semua", limit=0, jeda_detik=0, vault_root=tmp_path)
    assert ringkasan["platform"] == "semua"
    assert ringkasan["diproses"] == 2
    assert ringkasan["tersimpan"] == 2
    assert (tmp_path / "instagram" / "arsip_ig_a" / "media.jpg").is_file()
    assert (tmp_path / "tiktok" / "arsip_tt_b" / "media.mp4").is_file()
