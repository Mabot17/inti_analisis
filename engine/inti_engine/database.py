"""What: lapisan koneksi MongoDB Atlas dan helper upsert idempoten untuk inti_engine
Why: menjaga pool koneksi hemat ala pas-crm dan memastikan sinkronisasi ulang tidak membuat data ganda"""

from __future__ import annotations

import re
import time
from datetime import datetime, timezone
from typing import Any, Callable, TypeVar

from pymongo import ASCENDING, DESCENDING, MongoClient, ReturnDocument
from pymongo.database import Database
from pymongo.errors import AutoReconnect

T = TypeVar("T")

from inti_engine.core.modules.connectors.base import AkunDTO, KomentarDTO, KontenDTO

RE_RISALAH = re.compile(
    r"(?:INTI\s*[-–]\s*|risalah\s+|intisatu\.com/(?:baca/)?)(0\d{3})\b",
    re.IGNORECASE,
)


def deteksi_risalah_kode(teks: str | None) -> str | None:
    """What: ekstrak kode risalah 4 digit (mis. 0014) dari teks caption atau URL
    Why: menghubungkan konten media sosial langsung ke korpus risalah INTI secara otomatis"""
    if not teks:
        return None
    cocok = RE_RISALAH.search(teks)
    return cocok.group(1) if cocok else None


def _retry_mongo(fn: Callable[[], T], percobaan: int = 3) -> T:
    """What: ulangi operasi MongoDB singkat bila terkena AutoReconnect/TLS reset sementara
    Why: koneksi Atlas dari Windows sesekali memutus soket TLS saat jabat tangan awal"""
    for idx in range(percobaan):
        try:
            return fn()
        except AutoReconnect:
            if idx == percobaan - 1:
                raise
            time.sleep(0.5 * (idx + 1))
    raise RuntimeError("Tidak seharusnya tercapai")


def buat_klien_mongo(uri: str) -> MongoClient:
    """What: buat koneksi MongoClient dengan pool kecil yang stabil untuk Atlas
    Why: meniru config/db.js pas-crm (maxPoolSize=3) tanpa menjaga soket idle agar tidak memicu ECONNRESET"""
    if not uri:
        raise ValueError("MONGODB_URI wajib diisi sebelum membuka koneksi database")
    return MongoClient(
        uri,
        maxPoolSize=3,
        minPoolSize=0,
        maxIdleTimeMS=45000,
        connectTimeoutMS=20000,
        socketTimeoutMS=30000,
        serverSelectionTimeoutMS=20000,
    )


def ambil_db(client: MongoClient, db_name: str) -> Database:
    """What: ambil objek Database target dari MongoClient yang aktif
    Why: memastikan target DB eksplisit sesuai MONGODB_DB_NAME"""
    return client[db_name]


def next_sequence(db: Database, nama: str) -> int:
    """What: naikkan dan kembalikan nilai counter numerik secara atomik di koleksi counters
    Why: menjaga konsistensi ID numerik berurutan ala Counter.js pada pas-crm"""
    hasil = db["counters"].find_one_and_update(
        {"_id": nama},
        {"$inc": {"seq": 1}},
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return int(hasil["seq"])


def next_nomor(db: Database, nama: str, prefix: str, lebar: int = 4) -> str:
    """What: buat kode dokumen berawalan prefix dan padding nol dari next_sequence
    Why: menghasilkan kode antrean manusiawi seperti ANT-0001"""
    urut = next_sequence(db, nama)
    return f"{prefix}{str(urut).zfill(lebar)}"


def pastikan_indeks(db: Database) -> dict[str, list[str]]:
    """What: pastikan seluruh koleksi inti dan indeks unik majemuk sudah terbuat (idempoten)
    Why: menciptakan database baru di Atlas beserta skema indeks tanpa operasi destruktif"""
    koleksi_wajib = (
        "counters",
        "users",
        "channel_akuns",
        "akun_snapshots",
        "konten_posts",
        "konten_snapshots",
        "komentars",
        "audiens",
        "konten_antreans",
        "update_db_history",
    )
    ada = set(_retry_mongo(db.list_collection_names))
    for nama in koleksi_wajib:
        if nama not in ada:
            db.create_collection(nama)

    hasil: dict[str, list[str]] = {}
    hasil["users"] = [
        db["users"].create_index([("user_username", ASCENDING)], unique=True),
    ]
    hasil["channel_akuns"] = [
        db["channel_akuns"].create_index(
            [("platform", ASCENDING), ("akun_eksternal_id", ASCENDING)],
            unique=True,
        ),
    ]
    hasil["akun_snapshots"] = [
        db["akun_snapshots"].create_index(
            [
                ("platform", ASCENDING),
                ("akun_eksternal_id", ASCENDING),
                ("snapshot_tanggal", ASCENDING),
            ],
            unique=True,
        ),
    ]
    hasil["konten_posts"] = [
        db["konten_posts"].create_index(
            [("platform", ASCENDING), ("konten_eksternal_id", ASCENDING)],
            unique=True,
        ),
        db["konten_posts"].create_index(
            [("platform", ASCENDING), ("konten_terbit_pada", DESCENDING)],
        ),
        db["konten_posts"].create_index([("risalah_kode", ASCENDING)]),
    ]
    hasil["konten_snapshots"] = [
        db["konten_snapshots"].create_index(
            [
                ("platform", ASCENDING),
                ("konten_eksternal_id", ASCENDING),
                ("snapshot_diambil_pada", ASCENDING),
            ],
            unique=True,
        ),
    ]
    hasil["komentars"] = [
        db["komentars"].create_index(
            [("platform", ASCENDING), ("komentar_eksternal_id", ASCENDING)],
            unique=True,
        ),
        db["komentars"].create_index(
            [("platform", ASCENDING), ("konten_eksternal_id", ASCENDING)],
        ),
        db["komentars"].create_index([("komentar_status", ASCENDING)]),
    ]
    hasil["audiens"] = [
        db["audiens"].create_index([("audiens_kunci", ASCENDING)], unique=True),
    ]
    hasil["konten_antreans"] = [
        db["konten_antreans"].create_index([("antrean_kode", ASCENDING)], unique=True),
        db["konten_antreans"].create_index([("antrean_status", ASCENDING)]),
    ]
    return hasil


def hitung_engagement_rate(konten: KontenDTO) -> float:
    """What: hitung persentase engagement rate berbasis reach atau views
    Why: menjaga konsistensi metrik ER% di server maupun engine lokal"""
    dasar = konten.reach if konten.reach > 0 else konten.views
    if dasar <= 0:
        return 0.0
    total = (
        konten.total_interactions
        if konten.total_interactions > 0
        else (konten.likes + konten.comments_count + konten.shares + konten.saves)
    )
    return round((total / dasar) * 100.0, 2)


def upsert_akun(db: Database, akun: AkunDTO) -> None:
    """What: simpan atau perbarui profil kanal pada koleksi channel_akuns
    Why: menjaga data kanal terbaru tanpa duplikasi per (platform, akun_eksternal_id)"""
    sekarang = datetime.now(timezone.utc)
    kunci = {"platform": akun.platform, "akun_eksternal_id": akun.akun_eksternal_id}
    sudah = db["channel_akuns"].find_one(kunci, {"_id": 1})
    set_insert: dict[str, Any] = {"akun_aktif": True, "dibuat_pada": sekarang}
    if not sudah:
        set_insert["akun_id"] = next_sequence(db, "channel_akuns")

    db["channel_akuns"].update_one(
        kunci,
        {
            "$set": {
                "akun_username": akun.akun_username,
                "akun_nama": akun.akun_nama,
                "followers": akun.followers,
                "following": akun.following,
                "media_count": akun.media_count,
                "raw_metrics": akun.raw_metrics,
                "akun_terakhir_sync": sekarang,
                "diperbarui_pada": sekarang,
            },
            "$setOnInsert": set_insert,
        },
        upsert=True,
    )


def simpan_akun_snapshot(
    db: Database,
    akun: AkunDTO,
    snapshot_tanggal: str,
    reach: int = 0,
    profile_views: int = 0,
) -> None:
    """What: catat snapshot metrik akun harian ke akun_snapshots secara idempoten
    Why: membentuk deret waktu pertumbuhan pengikut dan jangkauan kanal per hari"""
    sekarang = datetime.now(timezone.utc)
    db["akun_snapshots"].update_one(
        {
            "platform": akun.platform,
            "akun_eksternal_id": akun.akun_eksternal_id,
            "snapshot_tanggal": snapshot_tanggal,
        },
        {
            "$set": {
                "followers": akun.followers,
                "following": akun.following,
                "media_count": akun.media_count,
                "reach": reach,
                "profile_views": profile_views,
                "raw_metrics": akun.raw_metrics,
                "diperbarui_pada": sekarang,
            },
            "$setOnInsert": {"dibuat_pada": sekarang},
        },
        upsert=True,
    )


def upsert_konten_dan_snapshot(
    db: Database,
    konten: KontenDTO,
    snapshot_diambil_pada: datetime,
    jendela: str = "manual",
    risalah_kode: str | None = None,
    sumber_produksi: str | None = None,
) -> None:
    """What: perbarui ringkasan terkini di konten_posts dan simpan jejak waktu di konten_snapshots
    Why: memisahkan kondisi terkini per postingan dengan riwayat pertumbuhan time-series"""
    sekarang = datetime.now(timezone.utc)
    kunci = {
        "platform": konten.platform,
        "konten_eksternal_id": konten.konten_eksternal_id,
    }
    kode_terdeteksi = risalah_kode or deteksi_risalah_kode(konten.konten_judul_caption)
    er_persen = hitung_engagement_rate(konten)

    sudah = db["konten_posts"].find_one(
        kunci,
        {
            "_id": 1,
            "risalah_kode": 1,
            "views": 1,
            "reach": 1,
            "shares": 1,
            "saves": 1,
            "watch_time_avg_sec": 1,
        },
    )
    set_insert: dict[str, Any] = {
        "dibuat_pada": sekarang,
        "sumber_produksi": sumber_produksi or "manual",
    }
    if not sudah:
        set_insert["konten_id"] = next_sequence(db, "konten_posts")

    punya_insights_baru = (
        konten.views > 0
        or konten.reach > 0
        or konten.shares > 0
        or konten.saves > 0
        or konten.watch_time_avg_sec > 0
    )
    views_final = konten.views if (punya_insights_baru or not sudah) else int(sudah.get("views") or 0)
    reach_final = konten.reach if (punya_insights_baru or not sudah) else int(sudah.get("reach") or 0)
    shares_final = konten.shares if (punya_insights_baru or not sudah) else int(sudah.get("shares") or 0)
    saves_final = konten.saves if (punya_insights_baru or not sudah) else int(sudah.get("saves") or 0)
    watch_final = (
        konten.watch_time_avg_sec
        if (punya_insights_baru or not sudah)
        else float(sudah.get("watch_time_avg_sec") or 0.0)
    )
    total_int_final = max(
        konten.total_interactions,
        konten.likes + konten.comments_count + shares_final + saves_final,
    )
    dasar_er = reach_final if reach_final > 0 else views_final
    er_final = round((total_int_final / dasar_er) * 100.0, 2) if dasar_er > 0 else er_persen

    fields_set: dict[str, Any] = {
        "akun_eksternal_id": konten.akun_eksternal_id,
        "konten_format": konten.konten_format,
        "konten_judul_caption": konten.konten_judul_caption,
        "konten_permalink": konten.konten_permalink,
        "konten_terbit_pada": konten.konten_terbit_pada,
        "views": views_final,
        "reach": reach_final,
        "likes": konten.likes,
        "comments_count": konten.comments_count,
        "shares": shares_final,
        "saves": saves_final,
        "total_interactions": total_int_final,
        "watch_time_avg_sec": watch_final,
        "engagement_rate": er_final,
        "platform_metrics": konten.platform_metrics,
        "terakhir_sync_pada": snapshot_diambil_pada,
        "diperbarui_pada": sekarang,
    }
    if kode_terdeteksi and not (sudah and sudah.get("risalah_kode")):
        fields_set["risalah_kode"] = kode_terdeteksi
    if konten.media_url:
        fields_set["media_url"] = konten.media_url
    if konten.thumbnail_url:
        fields_set["thumbnail_url"] = konten.thumbnail_url
    if konten.children_media:
        fields_set["children_media"] = konten.children_media

    db["konten_posts"].update_one(
        kunci,
        {"$set": fields_set, "$setOnInsert": set_insert},
        upsert=True,
    )

    db["konten_snapshots"].update_one(
        {
            "platform": konten.platform,
            "konten_eksternal_id": konten.konten_eksternal_id,
            "snapshot_diambil_pada": snapshot_diambil_pada,
        },
        {
            "$set": {
                "snapshot_jendela": jendela,
                "views": konten.views,
                "reach": konten.reach,
                "likes": konten.likes,
                "comments_count": konten.comments_count,
                "shares": konten.shares,
                "saves": konten.saves,
                "total_interactions": konten.total_interactions,
                "watch_time_avg_sec": konten.watch_time_avg_sec,
                "engagement_rate": er_persen,
                "platform_metrics": konten.platform_metrics,
                "diperbarui_pada": sekarang,
            },
            "$setOnInsert": {"dibuat_pada": sekarang},
        },
        upsert=True,
    )


def upsert_komentar_dan_audiens(db: Database, komentar: KomentarDTO) -> None:
    """What: simpan komentar ke koleksi komentars dan catat jejak pengomentar di audiens
    Why: menjaga inbox komentar tetap mutakhir tanpa menimpa status CRM atau balasan yang sudah diisi admin"""
    sekarang = datetime.now(timezone.utc)
    kunci = {
        "platform": komentar.platform,
        "komentar_eksternal_id": komentar.komentar_eksternal_id,
    }
    sudah = db["komentars"].find_one(kunci, {"_id": 1})
    set_insert: dict[str, Any] = {
        "komentar_status": "baru",
        "komentar_balasan_teks": None,
        "komentar_dibalas_pada": None,
        "dibuat_pada": sekarang,
    }
    if not sudah:
        set_insert["komentar_id"] = next_sequence(db, "komentars")

    db["komentars"].update_one(
        kunci,
        {
            "$set": {
                "konten_eksternal_id": komentar.konten_eksternal_id,
                "parent_komentar_eksternal_id": komentar.parent_komentar_eksternal_id,
                "pengomentar_username": komentar.pengomentar_username,
                "pengomentar_eksternal_id": komentar.pengomentar_eksternal_id,
                "komentar_teks": komentar.komentar_teks,
                "komentar_likes_count": komentar.komentar_likes_count,
                "komentar_dibuat_pada": komentar.komentar_dibuat_pada,
                "diperbarui_pada": sekarang,
            },
            "$setOnInsert": set_insert,
        },
        upsert=True,
    )

    identitas = komentar.pengomentar_eksternal_id or komentar.pengomentar_username
    if not identitas:
        return
    audiens_kunci = f"{komentar.platform}:{identitas}"
    sudah_audiens = db["audiens"].find_one({"audiens_kunci": audiens_kunci}, {"_id": 1})
    set_insert_audiens: dict[str, Any] = {"dibuat_pada": sekarang}
    if not sudah_audiens:
        set_insert_audiens["audiens_id"] = next_sequence(db, "audiens")
        if sudah:
            set_insert_audiens["total_komentar"] = 1

    update_audiens: dict[str, Any] = {
        "$set": {
            "audiens_nama_tampil": komentar.pengomentar_username or identitas,
            "platform_utama": komentar.platform,
            "terakhir_interaksi_pada": komentar.komentar_dibuat_pada,
            "diperbarui_pada": sekarang,
        },
        "$setOnInsert": set_insert_audiens,
    }
    if not sudah:
        update_audiens["$inc"] = {"total_komentar": 1}

    db["audiens"].update_one({"audiens_kunci": audiens_kunci}, update_audiens, upsert=True)


def simpan_status_arsip_media(
    db: Database,
    platform: str,
    konten_eksternal_id: str,
    arsip_meta: dict[str, Any],
) -> None:
    """What: perbarui subdokumen arsip_media pada konten_posts setelah media diunduh ke vault lokal
    Why: memisahkan penyimpanan biner lokal dari metadata ringan di MongoDB Atlas"""
    sekarang = datetime.now(timezone.utc)
    _retry_mongo(
        lambda: db["konten_posts"].update_one(
            {"platform": platform, "konten_eksternal_id": konten_eksternal_id},
            {"$set": {"arsip_media": arsip_meta, "diperbarui_pada": sekarang}},
        )
    )
