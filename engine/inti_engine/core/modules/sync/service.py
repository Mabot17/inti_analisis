"""What: orkestrator sinkronisasi satu kanal media sosial ke MongoDB Atlas
Why: menyatukan alur ambil profil, daftar konten, dan komentar dari PlatformConnector secara idempoten"""

from __future__ import annotations

from datetime import datetime, timezone

from pymongo.database import Database

from inti_engine.core.modules.connectors.base import PlatformConnector
from inti_engine.database import (
    simpan_akun_snapshot,
    upsert_akun,
    upsert_komentar_dan_audiens,
    upsert_konten_dan_snapshot,
)


def sinkron_kanal(
    db: Database,
    konektor: PlatformConnector,
    limit_konten: int = 50,
    dengan_komentar: bool = True,
    jendela: str = "manual",
) -> dict[str, object]:
    """What: jalankan sinkronisasi penuh satu platform ke koleksi channel_akuns, konten_posts, dan komentars
    Why: satu entry point sinkronisasi untuk CLI maupun scheduler lokal tanpa logika duplikat"""
    waktu_sync = datetime.now(timezone.utc)
    tanggal_str = waktu_sync.strftime("%Y-%m-%d")

    profil = konektor.ambil_profil()
    upsert_akun(db, profil)
    simpan_akun_snapshot(db, profil, snapshot_tanggal=tanggal_str)

    daftar_konten = konektor.ambil_daftar_konten(limit=limit_konten)
    total_komentar = 0
    for konten in daftar_konten:
        upsert_konten_dan_snapshot(
            db,
            konten,
            snapshot_diambil_pada=waktu_sync,
            jendela=jendela,
        )
        if dengan_komentar and konten.comments_count > 0:
            komentar_list = konektor.ambil_komentar(konten.konten_eksternal_id)
            for kom in komentar_list:
                upsert_komentar_dan_audiens(db, kom)
                total_komentar += 1

    return {
        "platform": konektor.platform,
        "akun_username": profil.akun_username,
        "konten_tersinkron": len(daftar_konten),
        "komentar_tersinkron": total_komentar,
        "waktu_sync": waktu_sync.isoformat(),
    }
