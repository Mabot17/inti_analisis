"""What: pengimpor arsip historis JSON dari folder exports/ ke MongoDB
Why: menjaga rekam jejak analitik Agustus-September 2025 tetap hidup di database tanpa hilang saat migrasi"""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from pymongo.database import Database

from inti_engine.core.modules.connectors.instagram.mapper import parse_waktu_ig, peta_konten_ig
from inti_engine.database import upsert_konten_dan_snapshot

RE_TANGGAL_BERKAS = re.compile(r"(\d{8})_(\d{6})")


def ekstrak_waktu_snapshot(nama_berkas: str, payload: dict[str, Any]) -> datetime:
    """What: tentukan waktu snapshot dari field export_timestamp atau pola tanggal pada nama berkas JSON
    Why: setiap berkas di exports/ mewakili satu titik waktu pengukuran performa konten"""
    if payload.get("export_timestamp"):
        return parse_waktu_ig(str(payload["export_timestamp"]))
    cocok = RE_TANGGAL_BERKAS.search(nama_berkas)
    if cocok:
        gabung = f"{cocok.group(1)}_{cocok.group(2)}"
        dt = datetime.strptime(gabung, "%Y%m%d_%H%M%S")
        return dt.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


def impor_arsip_exports(db: Database, exports_dir: Path) -> dict[str, int]:
    """What: baca seluruh berkas complete_analysis_*.json secara urut waktu lalu upsert ke MongoDB
    Why: mengisi konten_posts dengan angka terbaru dan konten_snapshots dengan deret waktu historis"""
    berkas_list = sorted(exports_dir.glob("*.json"))
    jumlah_berkas = 0
    jumlah_snapshot = 0
    id_unik: set[str] = set()

    for berkas in berkas_list:
        if " copy" in berkas.stem.lower():
            continue
        isi = json.loads(berkas.read_text(encoding="utf-8"))
        daftar_reels = isi.get("reels") or []
        waktu_snap = ekstrak_waktu_snapshot(berkas.name, isi)
        jumlah_berkas += 1

        for item in daftar_reels:
            if not item.get("id"):
                continue
            item_norm = {**item}
            item_norm.setdefault("media_type", "VIDEO")
            item_norm.setdefault("media_product_type", "REELS")
            dto = peta_konten_ig(item_norm, akun_eksternal_id="intisatu_ig_arsip")
            upsert_konten_dan_snapshot(
                db,
                dto,
                snapshot_diambil_pada=waktu_snap,
                jendela="arsip_export",
            )
            id_unik.add(dto.konten_eksternal_id)
            jumlah_snapshot += 1

    return {
        "berkas_diproses": jumlah_berkas,
        "snapshot_tersimpan": jumlah_snapshot,
        "konten_unik": len(id_unik),
    }
