"""What: konfigurasi jadwal latar belakang APScheduler untuk sinkronisasi berkala lokal
Why: meniru struktur splitbill_api/core/jobs/jobs_config.py agar engine siap berjalan sebagai daemon lokal"""

from __future__ import annotations

from apscheduler.schedulers.blocking import BlockingScheduler

from inti_engine.core.config import ZONA_WAKTU_SERVER


def buat_scheduler(zona_waktu: str = ZONA_WAKTU_SERVER) -> BlockingScheduler:
    """What: buat instance BlockingScheduler dengan zona waktu Asia/Jakarta
    Why: menjaga konsistensi jam eksekusi job analitik sesuai waktu target audiens Indonesia"""
    return BlockingScheduler(timezone=zona_waktu)
