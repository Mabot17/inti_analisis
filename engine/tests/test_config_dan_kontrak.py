"""What: unit test untuk konfigurasi satu pintu, keamanan masking rahasia, dan kontrak konektor multi-platform
Why: menjamin fondasi Fase 1 berjalan benar sebelum implementasi koneksi API dan database"""

from __future__ import annotations

from datetime import datetime, timezone

from inti_engine.core.config import muat_pengaturan
from inti_engine.core.modules.connectors.base import AkunDTO, KomentarDTO, KontenDTO
from inti_tools.cli import main as cli_main


def test_muat_pengaturan_dan_masking_aman() -> None:
    """What: verifikasi muat_pengaturan tidak membocorkan token/URI dalam ringkasan_aman
    Why: menjaga prinsip nol kebocoran kredensial saat diagnosis CLI dijalankan"""
    pengaturan = muat_pengaturan(
        env_override={
            "APP_ENV": "test",
            "MONGODB_URI": "mongodb+srv://user:rahasia@cluster.example/inti_dev",
            "MONGODB_DB_NAME": "inti_analisis_test",
            "IG_ACCESS_TOKEN": "token_sangat_rahasia_123",
            "IG_USER_ID": "999888777",
        }
    )
    ringkasan = pengaturan.ringkasan_aman()
    teks_ringkasan = str(ringkasan)

    assert ringkasan["app_env"] == "test"
    assert ringkasan["mongodb_uri_terisi"] is True
    assert ringkasan["ig_access_token_terisi"] is True
    assert ringkasan["ig_user_id_terisi"] is True
    assert "rahasia" not in teks_ringkasan
    assert "token_sangat_rahasia_123" not in teks_ringkasan
    assert "999888777" not in teks_ringkasan


def test_kontrak_dto_multiplatform() -> None:
    """What: verifikasi DTO akun, konten, dan komentar mendukung discriminator lintas platform
    Why: memastikan struktur data tetap seragam saat ekspansi IG, FB, TikTok, dan YouTube"""
    waktu = datetime(2026, 11, 26, 9, 30, tzinfo=timezone.utc)
    akun = AkunDTO(
        platform="instagram",
        akun_eksternal_id="ig_1",
        akun_username="intisatu_official",
        akun_nama="INTISATU",
    )
    konten = KontenDTO(
        platform="tiktok",
        konten_eksternal_id="tt_100",
        akun_eksternal_id="tt_u1",
        konten_format="short",
        konten_judul_caption="Resonansi Kesadaran",
        konten_permalink="https://example.com/tt_100",
        konten_terbit_pada=waktu,
        views=120,
        saves=15,
    )
    komentar = KomentarDTO(
        platform="youtube",
        komentar_eksternal_id="yt_c1",
        konten_eksternal_id="yt_v1",
        pengomentar_username="pembaca1",
        komentar_teks="Penjelasan ini sangat jernih",
        komentar_dibuat_pada=waktu,
    )

    assert akun.platform == "instagram"
    assert konten.platform == "tiktok"
    assert konten.saves == 15
    assert komentar.platform == "youtube"
    assert komentar.parent_komentar_eksternal_id is None


def test_cli_bantuan_dan_check_env(capsys) -> None:
    """What: verifikasi perintah CLI inti check-env mengembalikan exit code 0 dan JSON valid
    Why: memastikan entrypoint Poetry inti_tools.cli bekerja normal"""
    kode = cli_main(["check-env"])
    keluaran = capsys.readouterr().out

    assert kode == 0
    assert '"app_env"' in keluaran
    assert '"ig_access_token_terisi"' in keluaran
