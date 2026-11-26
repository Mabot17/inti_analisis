"""What: pemuat konfigurasi terpusat satu pintu dari .env dan environment sistem
Why: menghindari pembacaan os.environ/.env tersebar di banyak modul dan menjaga kredensial tetap aman tanpa tercetak"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import dotenv_values

ZONA_WAKTU_SERVER = "Asia/Jakarta"

ENGINE_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = ENGINE_ROOT.parent
CORE_ENV_FILE = Path(__file__).resolve().parent / ".env"
ROOT_ENV_FILE = REPO_ROOT / ".env"

OUTPUT_FOLDER = ENGINE_ROOT / "inti_outputs"
LOG_FOLDER = ENGINE_ROOT / "inti_logs"
ARSIP_FOLDER = ENGINE_ROOT / "arsip"
VAULT_FOLDER = ARSIP_FOLDER / "vault"


def _muat_env_tergabung(
    root_env: Path = ROOT_ENV_FILE,
    core_env: Path = CORE_ENV_FILE,
) -> dict[str, str]:
    """What: gabungkan pasangan kunci-nilai dari root .env, core/.env, dan os.environ secara berurutan
    Why: nilai di os.environ menimpa berkas .env agar pengujian, CI, dan override lokal mudah tanpa ubah file"""
    gabungan: dict[str, str] = {}
    for berkas in (root_env, core_env):
        if berkas.is_file():
            for k, v in dotenv_values(berkas).items():
                if v is not None:
                    gabungan[k] = v
    for k, v in os.environ.items():
        gabungan[k] = v
    return gabungan


@dataclass(frozen=True)
class PengaturanEngine:
    """What: representasi immutable konfigurasi engine tanpa mengekspos rahasia saat ditampilkan
    Why: memastikan modul hilir membaca tipe konfigurasi yang konsisten dan aman dari kebocoran token di log"""

    app_env: str
    local_tz: str
    mongodb_uri: str | None
    mongodb_db_name: str
    ig_api_base_url: str
    ig_api_version: str
    ig_user_id: str | None
    ig_access_token: str | None
    inti_repo_markdowns: Path

    def ringkasan_aman(self) -> dict[str, object]:
        """What: hasilkan ringkasan status konfigurasi tanpa nilai token, password, atau URI kredensial
        Why: memudahkan diagnosis environment saat CLI/check dijalankan tanpa pernah mencetak rahasia"""
        return {
            "app_env": self.app_env,
            "local_tz": self.local_tz,
            "mongodb_uri_terisi": bool(self.mongodb_uri),
            "mongodb_db_name": self.mongodb_db_name,
            "ig_api_base_url": self.ig_api_base_url,
            "ig_api_version": self.ig_api_version,
            "ig_user_id_terisi": bool(self.ig_user_id),
            "ig_access_token_terisi": bool(self.ig_access_token),
            "inti_repo_markdowns_ada": self.inti_repo_markdowns.is_dir(),
        }


def muat_pengaturan(
    env_override: dict[str, str] | None = None,
) -> PengaturanEngine:
    """What: bangun objek PengaturanEngine dari sumber env tergabung atau dictionary override untuk uji
    Why: satu pintu inisialisasi konfigurasi yang mudah diuji di pytest tanpa menyentuh berkas .env nyata"""
    sumber = _muat_env_tergabung() if env_override is None else dict(env_override)

    def ambil(kunci: str, default: str | None = None) -> str | None:
        nilai = sumber.get(kunci)
        if nilai in (None, ""):
            return default
        return nilai.strip()

    default_markdowns = REPO_ROOT.parent / "inti_repo" / "markdowns"
    path_markdowns = Path(ambil("INTI_REPO_MARKDOWNS") or str(default_markdowns))

    return PengaturanEngine(
        app_env=ambil("APP_ENV", "development") or "development",
        local_tz=ambil("LOCAL_TZ", ZONA_WAKTU_SERVER) or ZONA_WAKTU_SERVER,
        mongodb_uri=ambil("MONGODB_URI"),
        mongodb_db_name=ambil("MONGODB_DB_NAME", "inti_analisis_dev") or "inti_analisis_dev",
        ig_api_base_url=ambil("IG_API_BASE_URL", "https://graph.instagram.com") or "https://graph.instagram.com",
        ig_api_version=ambil("IG_API_VERSION", "v22.0") or "v22.0",
        ig_user_id=ambil("IG_USER_ID"),
        ig_access_token=ambil("IG_ACCESS_TOKEN"),
        inti_repo_markdowns=path_markdowns,
    )
