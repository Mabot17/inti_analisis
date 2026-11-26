"""What: kontrak abstrak konektor multi-platform dan model DTO terstandarisasi untuk MongoDB
Why: memastikan ekspansi Instagram, Facebook, TikTok, dan YouTube menghasilkan bentuk data seragam tanpa ubah skema DB"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

PlatformNama = Literal["instagram", "facebook", "tiktok", "youtube"]
KontenFormat = Literal["reel", "short", "video", "image", "carousel", "text"]


@dataclass(frozen=True)
class AkunDTO:
    """What: representasi standar profil akun kanal pada satu platform media sosial
    Why: menyamakan field dasar profil lintas platform sebelum disimpan ke koleksi channel_akuns"""

    platform: PlatformNama
    akun_eksternal_id: str
    akun_username: str
    akun_nama: str
    followers: int = 0
    following: int = 0
    media_count: int = 0
    raw_metrics: dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class KontenDTO:
    """What: representasi standar satu konten/postingan dan metrik engagement utamanya
    Why: menormalkan metrik inti lintas IG, FB, TikTok, dan YouTube sambil menjaga metrik khusus di platform_metrics"""

    platform: PlatformNama
    konten_eksternal_id: str
    akun_eksternal_id: str
    konten_format: KontenFormat
    konten_judul_caption: str
    konten_permalink: str
    konten_terbit_pada: datetime
    views: int = 0
    reach: int = 0
    likes: int = 0
    comments_count: int = 0
    shares: int = 0
    saves: int = 0
    total_interactions: int = 0
    watch_time_avg_sec: float = 0.0
    media_url: str = ""
    thumbnail_url: str = ""
    children_media: list[dict[str, object]] = field(default_factory=list)
    platform_metrics: dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True)
class KomentarDTO:
    """What: representasi standar komentar audiens beserta opsional parent untuk balasan berantai
    Why: menyatukan komentar semua platform ke satu inbox komentar di MongoDB"""

    platform: PlatformNama
    komentar_eksternal_id: str
    konten_eksternal_id: str
    pengomentar_username: str
    komentar_teks: str
    komentar_dibuat_pada: datetime
    komentar_likes_count: int = 0
    pengomentar_eksternal_id: str | None = None
    parent_komentar_eksternal_id: str | None = None


class PlatformConnector(ABC):
    """What: antarmuka dasar yang wajib diimplementasikan setiap adapter platform media sosial
    Why: menjamin modul sinkronisasi dapat memanggil setiap platform secara seragam tanpa cabang khusus"""

    platform: PlatformNama

    @abstractmethod
    def ambil_profil(self) -> AkunDTO:
        """What: ambil ringkasan profil akun kanal terkini dari API platform
        Why: memperbarui data kanal dan snapshot pertumbuhan pengikut"""

    @abstractmethod
    def ambil_daftar_konten(self, limit: int = 50) -> list[KontenDTO]:
        """What: ambil daftar konten terbaru beserta metrik performa masing-masing
        Why: menyuplai katalog konten_posts dan konten_snapshots di MongoDB"""

    @abstractmethod
    def ambil_komentar(self, konten_eksternal_id: str) -> list[KomentarDTO]:
        """What: ambil teks komentar dan balasan untuk satu konten tertentu
        Why: mengisi inbox komentar dan CRM audiens pembaca aktif"""
