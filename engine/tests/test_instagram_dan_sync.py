"""What: uji konektor Instagram (semua tipe media & replies komentar), deteksi risalah, dan impor arsip JSON
Why: memastikan seluruh alur pemetaan API, keamanan token pada error, dan penulisan MongoDB teruji otomatis"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
import pytest

from inti_engine.core.modules.connectors.instagram.connector import (
    InstagramApiError,
    InstagramConnector,
)
from inti_engine.core.modules.connectors.instagram.mapper import (
    parse_waktu_ig,
    peta_komentar_ig,
)
from inti_engine.core.modules.sync.import_exports import impor_arsip_exports
from inti_engine.core.modules.sync.service import sinkron_kanal
from inti_engine.database import deteksi_risalah_kode


class _FakeKoleksi:
    """What: simulasi koleksi MongoDB di memori yang mendukung operasi upsert dan counter uji
    Why: menguji logika upsert_*, idempotensi total_komentar, dan impor exports tanpa butuh server DB"""

    def __init__(self) -> None:
        """What: inisialisasi penyimpanan dokumen di memori
        Why: setiap koleksi mock berdiri sendiri per test"""
        self.dokumen: list[dict[str, Any]] = []

    def _cocok(self, doc: dict[str, Any], filter_q: dict[str, Any]) -> bool:
        return all(doc.get(k) == v for k, v in filter_q.items())

    def find_one(self, filter_q: dict[str, Any], projection: dict[str, int] | None = None) -> dict[str, Any] | None:
        """What: cari satu dokumen pertama yang cocok dengan filter sederhana
        Why: meniru find_one pymongo pada database.py"""
        for doc in self.dokumen:
            if self._cocok(doc, filter_q):
                return dict(doc)
        return None

    def find_one_and_update(
        self,
        filter_q: dict[str, Any],
        update_q: dict[str, Any],
        upsert: bool = False,
        return_document: Any = None,
    ) -> dict[str, Any]:
        """What: simulasikan $inc atomik untuk koleksi counters
        Why: memastikan next_sequence menghasilkan angka naik 1, 2, 3 secara akurat"""
        target = next((d for d in self.dokumen if self._cocok(d, filter_q)), None)
        if target is None and upsert:
            target = dict(filter_q)
            self.dokumen.append(target)
        assert target is not None
        for k, v in (update_q.get("$inc") or {}).items():
            target[k] = int(target.get(k, 0)) + int(v)
        return dict(target)

    def update_one(
        self,
        filter_q: dict[str, Any],
        update_q: dict[str, Any],
        upsert: bool = False,
    ) -> None:
        """What: simulasikan $set, $setOnInsert, dan $inc untuk upsert koleksi MongoDB
        Why: menguji bahwa pemanggilan sinkronisasi berulang bersifat idempoten"""
        target = next((d for d in self.dokumen if self._cocok(d, filter_q)), None)
        is_baru = target is None
        if is_baru:
            if not upsert:
                return
            target = dict(filter_q)
            self.dokumen.append(target)
            for k, v in (update_q.get("$setOnInsert") or {}).items():
                target[k] = v
        for k, v in (update_q.get("$set") or {}).items():
            target[k] = v
        for k, v in (update_q.get("$inc") or {}).items():
            target[k] = int(target.get(k, 0)) + int(v)


class _FakeDatabase:
    """What: simulasi objek Database pymongo berbasis kamus _FakeKoleksi
    Why: memudahkan verifikasi jumlah record akhir di setiap koleksi setelah sync"""

    def __init__(self) -> None:
        self._koleksi: dict[str, _FakeKoleksi] = {}

    def __getitem__(self, nama: str) -> _FakeKoleksi:
        if nama not in self._koleksi:
            self._koleksi[nama] = _FakeKoleksi()
        return self._koleksi[nama]


def test_parse_waktu_dan_deteksi_risalah() -> None:
    """What: verifikasi parser waktu IG lintas format dan ekstraksi kode risalah 4 digit
    Why: exports lama dan API baru memakai format waktu berbeda serta pola caption INTI beragam"""
    dt_iso = parse_waktu_ig("2025-08-25T11:54:10+0000")
    dt_spasi = parse_waktu_ig("2025-09-15 21:12:50+07:00")

    assert dt_iso == datetime(2025, 8, 25, 11, 54, 10, tzinfo=timezone.utc)
    assert dt_spasi == datetime(2025, 9, 15, 14, 12, 50, tzinfo=timezone.utc)
    assert deteksi_risalah_kode("INTI - 0014 - PART 2") == "0014"
    assert deteksi_risalah_kode("Baca lengkap di intisatu.com/baca/0060") == "0060"
    assert deteksi_risalah_kode("Tanpa nomor kode") is None


def test_instagram_connector_semua_media_dan_komentar() -> None:
    """What: uji InstagramConnector lewat MockTransport untuk profil, VIDEO, CAROUSEL_ALBUM, dan replies
    Why: memastikan konektor mengambil seluruh tipe media, teks komentar asli, serta bebas bocor token"""

    def handler(request: httpx.Request) -> httpx.Response:
        jalur = request.url.path
        if jalur == "/12345":
            return httpx.Response(
                200,
                json={
                    "id": "12345",
                    "username": "intisatu.id",
                    "name": "INTISATU",
                    "followers_count": 250,
                    "follows_count": 10,
                    "media_count": 2,
                },
            )
        if jalur == "/12345/media":
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "m_video",
                            "caption": "INTI - 0014 Resonansi",
                            "media_type": "VIDEO",
                            "media_product_type": "REELS",
                            "permalink": "https://instagram.com/reel/abc",
                            "timestamp": "2026-11-20T10:00:00+0700",
                            "like_count": 12,
                            "comments_count": 2,
                        },
                        {
                            "id": "m_carousel",
                            "caption": "OneMath ringkas",
                            "media_type": "CAROUSEL_ALBUM",
                            "media_product_type": "FEED",
                            "permalink": "https://instagram.com/p/xyz",
                            "timestamp": "2026-11-21T10:00:00+0700",
                            "like_count": 9,
                            "comments_count": 0,
                        },
                    ]
                },
            )
        if jalur == "/m_video/insights":
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"name": "views", "values": [{"value": 420}]},
                        {"name": "reach", "values": [{"value": 360}]},
                        {"name": "shares", "values": [{"value": 8}]},
                        {"name": "saved", "values": [{"value": 15}]},
                        {"name": "total_interactions", "values": [{"value": 37}]},
                        {"name": "ig_reels_avg_watch_time", "values": [{"value": 6400}]},
                    ]
                },
            )
        if jalur == "/m_carousel/insights":
            return httpx.Response(
                200,
                json={
                    "data": [
                        {"name": "reach", "values": [{"value": 180}]},
                        {"name": "saved", "values": [{"value": 6}]},
                        {"name": "total_interactions", "values": [{"value": 15}]},
                    ]
                },
            )
        if jalur == "/m_video/comments":
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "c_1",
                            "text": "Tulisan 0014 sangat relevan",
                            "username": "pembaca_setia",
                            "timestamp": "2026-11-20T12:00:00+0700",
                            "like_count": 3,
                            "replies": {
                                "data": [
                                    {
                                        "id": "c_1_r1",
                                        "text": "Terima kasih sudah menyimak",
                                        "username": "intisatu.id",
                                        "timestamp": "2026-11-20T12:30:00+0700",
                                        "like_count": 1,
                                    }
                                ]
                            },
                        }
                    ]
                },
            )
        return httpx.Response(404, json={"error": {"message": "Not found"}})

    klien_http = httpx.Client(transport=httpx.MockTransport(handler))
    konektor = InstagramConnector(
        access_token="rahasia_super_jangan_bocor",
        user_id="12345",
        http_client=klien_http,
    )
    db = _FakeDatabase()
    hasil_pertama = sinkron_kanal(db, konektor)
    hasil_ulang = sinkron_kanal(db, konektor)

    assert hasil_pertama["konten_tersinkron"] == 2
    assert hasil_pertama["komentar_tersinkron"] == 2
    assert hasil_ulang["komentar_tersinkron"] == 2
    assert len(db["konten_posts"].dokumen) == 2
    assert db["konten_posts"].dokumen[0]["risalah_kode"] == "0014"
    assert db["konten_posts"].dokumen[0]["watch_time_avg_sec"] == 6.4
    assert db["konten_posts"].dokumen[1]["konten_format"] == "carousel"
    assert len(db["komentars"].dokumen) == 2
    assert db["komentars"].dokumen[1]["parent_komentar_eksternal_id"] == "c_1"

    pembaca = next(d for d in db["audiens"].dokumen if d["audiens_nama_tampil"] == "pembaca_setia")
    assert pembaca["total_komentar"] == 1


def test_error_ig_tidak_membocorkan_token() -> None:
    """What: pastikan InstagramApiError saat HTTP 400/401 tidak pernah mengandung access_token
    Why: mencegah rahasia token ikut tertulis ke log atau stderr"""

    def handler_gagal(_: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": "Invalid OAuth access token"}})

    konektor = InstagramConnector(
        access_token="TOKEN_RAHASIA_XYZ",
        user_id="12345",
        http_client=httpx.Client(transport=httpx.MockTransport(handler_gagal)),
    )
    with pytest.raises(InstagramApiError) as exc:
        konektor.ambil_profil()

    assert "TOKEN_RAHASIA_XYZ" not in str(exc.value)
    assert "Invalid OAuth access token" in str(exc.value)


def test_impor_arsip_exports_idempoten(tmp_path: Path) -> None:
    """What: verifikasi impor berkas exports/*.json mengabaikan salinan 'copy' dan menyimpan snapshot unik
    Why: menjaga migrasi data historis 2025 bersih dari duplikasi"""
    contoh = {
        "profile": {},
        "export_timestamp": "2025-09-16T15:30:18+07:00",
        "reels": [
            {
                "id": "r_1",
                "caption": "INTI - 0001 Resonansi",
                "timestamp": "2025-09-15 21:12:50+07:00",
                "like_count": 4,
                "comments_count": 1,
                "views": 100,
                "reach": 80,
                "saved": 5,
                "shares": 2,
                "ig_reels_avg_watch_time": 4500,
            }
        ],
    }
    (tmp_path / "complete_analysis_20250916_153018.json").write_text(
        json.dumps(contoh), encoding="utf-8"
    )
    (tmp_path / "complete_analysis_20250916_153018 copy.json").write_text(
        json.dumps(contoh), encoding="utf-8"
    )

    db = _FakeDatabase()
    ringkasan = impor_arsip_exports(db, tmp_path)

    assert ringkasan["berkas_diproses"] == 1
    assert ringkasan["snapshot_tersimpan"] == 1
    assert ringkasan["konten_unik"] == 1
    assert db["konten_posts"].dokumen[0]["saves"] == 5


def test_peta_komentar_dari_objek_from() -> None:
    """What: pastikan peta_komentar_ig membaca username dari field from bila username root kosong
    Why: Graph API berbeda versi kadang menaruh username di dalam objek from"""
    daftar = peta_komentar_ig(
        {
            "id": "k_9",
            "text": "Mohon bahas simpul 0002",
            "from": {"id": "u_99", "username": "penanya_99"},
            "timestamp": "2026-11-26T08:00:00+0000",
        },
        konten_eksternal_id="m_9",
    )
    assert len(daftar) == 1
    assert daftar[0].pengomentar_username == "penanya_99"
    assert daftar[0].pengomentar_eksternal_id == "u_99"


def test_impor_arsip_toleran_nilai_na(tmp_path: Path) -> None:
    """What: pastikan peta_konten_ig dan impor_arsip_exports tidak gagal bila field metrik berisi 'N/A'
    Why: arsip JSON awal Agustus 2025 menyimpan string 'N/A' pada kolom metrik yang belum tersedia"""
    contoh = {
        "export_timestamp": "2025-08-26T14:31:57+07:00",
        "reels": [
            {
                "id": "r_na",
                "caption": "Contoh arsip lama",
                "timestamp": "2025-08-25T11:54:10+0000",
                "like_count": 2,
                "comments_count": 1,
                "views": "N/A",
                "reach": "N/A",
                "saved": "N/A",
                "ig_reels_avg_watch_time": "N/A",
            }
        ],
    }
    (tmp_path / "complete_analysis_20250826_143157.json").write_text(
        json.dumps(contoh), encoding="utf-8"
    )
    db = _FakeDatabase()
    hasil = impor_arsip_exports(db, tmp_path)

    assert hasil["konten_unik"] == 1
    assert db["konten_posts"].dokumen[0]["views"] == 0
    assert db["konten_posts"].dokumen[0]["likes"] == 2


def test_graph_facebook_tanpa_insights_jaga_data_historis() -> None:
    """What: verifikasi adapter graph.facebook.com melewati insights saat izin ditolak tanpa menimpa views lama dengan 0
    Why: token EAAP tanpa instagram_manage_insights tetap harus menarik postingan dan komentar secara aman"""

    def handler(request: httpx.Request) -> httpx.Response:
        jalur = request.url.path
        if jalur == "/v22.0/1784":
            assert "account_type" not in (request.url.params.get("fields") or "")
            return httpx.Response(
                200,
                json={"id": "1784", "username": "intisatu", "followers_count": 10, "media_count": 1},
            )
        if jalur == "/v22.0/1784/media":
            return httpx.Response(
                200,
                json={
                    "data": [
                        {
                            "id": "r_1",
                            "caption": "INTI - 0001",
                            "media_type": "VIDEO",
                            "media_product_type": "REELS",
                            "permalink": "https://instagram.com/reel/1",
                            "timestamp": "2025-09-15T14:00:00+0000",
                            "like_count": 9,
                            "comments_count": 0,
                        }
                    ]
                },
            )
        if jalur == "/v22.0/r_1/insights":
            return httpx.Response(
                400,
                json={"error": {"message": "(#10) Application does not have permission for this action"}},
            )
        return httpx.Response(404)

    db = _FakeDatabase()
    db["konten_posts"].dokumen.append(
        {
            "platform": "instagram",
            "konten_eksternal_id": "r_1",
            "konten_id": 1,
            "views": 140,
            "reach": 120,
            "saves": 3,
            "shares": 1,
            "watch_time_avg_sec": 5.5,
        }
    )

    konektor = InstagramConnector(
        access_token="EAAP_TEST",
        user_id="1784",
        base_url="https://graph.facebook.com",
        api_version="v22.0",
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    hasil = sinkron_kanal(db, konektor)

    assert hasil["konten_tersinkron"] == 1
    post = db["konten_posts"].dokumen[0]
    assert post["likes"] == 9
    assert post["views"] == 140
    assert post["saves"] == 3


def test_paginasi_cursor_after_media() -> None:
    """What: pastikan ambil_daftar_konten mengikuti cursor paging.cursors.after antar halaman
    Why: URL paging.next Graph API kadang berpindah versi dan ditolak (403) sehingga cursor after jauh lebih stabil"""

    def handler(request: httpx.Request) -> httpx.Response:
        after = request.url.params.get("after")
        if request.url.path == "/v22.0/1784/media":
            if not after:
                return httpx.Response(
                    200,
                    json={
                        "data": [{"id": "m1", "media_type": "IMAGE", "timestamp": "2026-01-01T00:00:00+0000"}],
                        "paging": {"cursors": {"after": "CUR_2"}, "next": "https://graph.facebook.com/v23.0/should_not_call"},
                    },
                )
            if after == "CUR_2":
                return httpx.Response(
                    200,
                    json={
                        "data": [{"id": "m2", "media_type": "VIDEO", "timestamp": "2026-01-02T00:00:00+0000"}],
                        "paging": {},
                    },
                )
        return httpx.Response(404)

    kon = InstagramConnector(
        access_token="EAA_TEST",
        user_id="1784",
        base_url="https://graph.facebook.com",
        api_version="v22.0",
        http_client=httpx.Client(transport=httpx.MockTransport(handler)),
    )
    hasil = kon.ambil_daftar_konten(limit=10, dengan_insights=False)
    assert [m.konten_eksternal_id for m in hasil] == ["m1", "m2"]
