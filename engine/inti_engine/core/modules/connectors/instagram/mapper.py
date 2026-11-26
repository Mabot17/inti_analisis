"""What: fungsi pemetaan payload mentah Instagram Graph API dan arsip JSON ke DTO seragam
Why: menangani variasi format timestamp IG, tipe media (VIDEO/IMAGE/CAROUSEL), dan struktur komentar/replies di satu tempat"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from inti_engine.core.modules.connectors.base import (
    AkunDTO,
    KomentarDTO,
    KontenDTO,
    KontenFormat,
)


def parse_waktu_ig(raw: str | datetime | None) -> datetime:
    """What: ubah string timestamp Instagram (ISO 8601, spasi +07:00, atau +0000) menjadi datetime UTC
    Why: respons Graph API dan arsip JSON historis memakai format offset waktu yang beragam"""
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    if not raw:
        return datetime.now(timezone.utc)

    teks = raw.strip()
    if teks.endswith("Z"):
        teks = teks[:-1] + "+00:00"
    if len(teks) >= 5 and (teks[-5] in ("+", "-")) and teks[-3] != ":":
        teks = teks[:-2] + ":" + teks[-2:]
    try:
        dt = datetime.fromisoformat(teks)
    except ValueError:
        return datetime.now(timezone.utc)
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def deteksi_format_ig(
    media_type: str | None,
    media_product_type: str | None = None,
) -> KontenFormat:
    """What: petakan media_type dan media_product_type Instagram ke tipe KontenFormat standar
    Why: menyamakan klasifikasi format konten antar platform (reel, video, image, carousel)"""
    jenis = (media_type or "").upper()
    produk = (media_product_type or "").upper()
    if produk == "REELS":
        return "reel"
    if jenis == "VIDEO":
        return "reel" if produk != "FEED" else "video"
    if jenis == "CAROUSEL_ALBUM":
        return "carousel"
    return "image"


def ekstrak_nilai_insights(insights_payload: dict[str, Any]) -> dict[str, Any]:
    """What: ubah daftar data insights IG API [{name, values:[{value}]}] menjadi kamus datar
    Why: menyederhanakan pembacaan metrik views, reach, shares, saved, dan watch time"""
    hasil: dict[str, Any] = {}
    for entri in insights_payload.get("data", []) or []:
        nama = entri.get("name")
        nilai_list = entri.get("values") or []
        if nama and nilai_list:
            hasil[nama] = nilai_list[0].get("value", 0)
    return hasil


def _ke_int(nilai: Any) -> int:
    """What: konversi aman nilai metrik IG menjadi bilangan bulat dengan fallback 0
    Why: arsip JSON lama sering menaruh string 'N/A' atau kosong saat metrik tidak tersedia"""
    if nilai in (None, "", "N/A", "-"):
        return 0
    try:
        return int(float(nilai))
    except (TypeError, ValueError):
        return 0


def _ke_float(nilai: Any) -> float:
    """What: konversi aman nilai metrik desimal IG menjadi float dengan fallback 0.0
    Why: menghindari gagal parsing saat field watch_time bernilai 'N/A' atau string non-numerik"""
    if nilai in (None, "", "N/A", "-"):
        return 0.0
    try:
        return float(nilai)
    except (TypeError, ValueError):
        return 0.0


def peta_profil_ig(payload: dict[str, Any]) -> AkunDTO:
    """What: konversi respons profil Instagram Graph API menjadi AkunDTO standar
    Why: memisahkan bentuk mentah API Instagram dari penyimpanan database MongoDB"""
    eksternal_id = str(payload.get("id") or "")
    return AkunDTO(
        platform="instagram",
        akun_eksternal_id=eksternal_id,
        akun_username=str(payload.get("username") or ""),
        akun_nama=str(payload.get("name") or payload.get("username") or ""),
        followers=_ke_int(payload.get("followers_count")),
        following=_ke_int(payload.get("follows_count")),
        media_count=_ke_int(payload.get("media_count")),
        raw_metrics={
            "account_type": payload.get("account_type"),
            "biography": payload.get("biography"),
            "website": payload.get("website"),
        },
    )


def peta_konten_ig(
    item: dict[str, Any],
    insights: dict[str, Any] | None = None,
    akun_eksternal_id: str = "",
) -> KontenDTO:
    """What: gabungkan item media Instagram dan metrik insights menjadi KontenDTO seragam
    Why: mendukung VIDEO/REELS, IMAGE, maupun CAROUSEL_ALBUM serta format arsip JSON lama"""
    metrik = {**item, **(insights or {})}
    views = _ke_int(metrik.get("views") or metrik.get("plays") or metrik.get("video_views"))
    reach = _ke_int(metrik.get("reach"))
    likes = _ke_int(metrik.get("likes") or metrik.get("like_count"))
    comments_count = _ke_int(metrik.get("comments") or metrik.get("comments_count"))
    shares = _ke_int(metrik.get("shares"))
    saves = _ke_int(metrik.get("saved") or metrik.get("saves"))
    total_interactions = _ke_int(
        metrik.get("total_interactions") or metrik.get("total_engagement")
    ) or (likes + comments_count + shares + saves)
    avg_watch_ms = _ke_float(metrik.get("ig_reels_avg_watch_time"))
    avg_watch_sec = round(avg_watch_ms / 1000.0, 2) if avg_watch_ms > 0 else 0.0

    khusus_platform: dict[str, Any] = {}
    for kunci in (
        "media_type",
        "media_product_type",
        "ig_reels_video_view_total_time",
        "ig_reels_avg_watch_time",
        "caption_length",
        "hashtag_count",
        "mention_count",
    ):
        if kunci in metrik and metrik[kunci] is not None:
            khusus_platform[kunci] = metrik[kunci]

    children_raw = (item.get("children") or {}).get("data") or []
    children_media = [
        {
            "id": str(c.get("id") or ""),
            "media_type": str(c.get("media_type") or ""),
            "media_url": str(c.get("media_url") or ""),
            "thumbnail_url": str(c.get("thumbnail_url") or ""),
        }
        for c in children_raw
        if c.get("media_url") or c.get("thumbnail_url")
    ]

    return KontenDTO(
        platform="instagram",
        konten_eksternal_id=str(item.get("id") or ""),
        akun_eksternal_id=akun_eksternal_id or str(item.get("username") or ""),
        konten_format=deteksi_format_ig(
            item.get("media_type"),
            item.get("media_product_type"),
        ),
        konten_judul_caption=str(item.get("caption") or ""),
        konten_permalink=str(item.get("permalink") or ""),
        konten_terbit_pada=parse_waktu_ig(item.get("timestamp")),
        views=views,
        reach=reach,
        likes=likes,
        comments_count=comments_count,
        shares=shares,
        saves=saves,
        total_interactions=total_interactions,
        watch_time_avg_sec=avg_watch_sec,
        media_url=str(item.get("media_url") or ""),
        thumbnail_url=str(item.get("thumbnail_url") or ""),
        children_media=children_media,
        platform_metrics=khusus_platform,
    )


def peta_komentar_ig(
    item: dict[str, Any],
    konten_eksternal_id: str,
    parent_id: str | None = None,
) -> list[KomentarDTO]:
    """What: konversi satu objek komentar Instagram beserta daftar replies-nya menjadi daftar KomentarDTO
    Why: meratakan komentar utama dan sub-balasan agar seluruh alur percakapan masuk inbox DB"""
    hasil: list[KomentarDTO] = []
    komentar_id = str(item.get("id") or "")
    from_obj = item.get("from") or {}
    username = str(item.get("username") or from_obj.get("username") or "")
    pengomentar_id = str(from_obj.get("id")) if from_obj.get("id") else None

    hasil.append(
        KomentarDTO(
            platform="instagram",
            komentar_eksternal_id=komentar_id,
            konten_eksternal_id=konten_eksternal_id,
            pengomentar_username=username,
            komentar_teks=str(item.get("text") or ""),
            komentar_dibuat_pada=parse_waktu_ig(item.get("timestamp")),
            komentar_likes_count=_ke_int(item.get("like_count")),
            pengomentar_eksternal_id=pengomentar_id,
            parent_komentar_eksternal_id=parent_id,
        )
    )

    balasan_blok = (item.get("replies") or {}).get("data") or []
    for balasan in balasan_blok:
        hasil.extend(
            peta_komentar_ig(
                balasan,
                konten_eksternal_id=konten_eksternal_id,
                parent_id=komentar_id,
            )
        )
    return hasil
