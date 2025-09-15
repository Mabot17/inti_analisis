#!/usr/bin/env python3
"""
IG Reels Analyst CLI — Terminal app for Instagram Reels analytics

✅ Works with Instagram Graph API (graph.facebook.com), NOT Basic Display (graph.instagram.com)
✅ Compatible with Graph API v22 "Views" metric (auto-fallback to legacy metrics like "plays"/"impressions")
✅ Pulls profile info, lists media, filters Reels, fetches insights, exports to CSV, and runs lightweight analysis

Requirements
------------
- Python 3.9+
- `pip install requests`
- An Instagram *Business* or *Creator* account linked to a Facebook Page
- Long-lived User Access Token with the following permissions/scopes (app in Live mode for production):
  - instagram_basic
  - pages_show_list
  - instagram_manage_insights
  - (optional) instagram_manage_comments — only if you want to fetch comments text

Environment variables (recommended)
-----------------------------------
- IG_ACCESS_TOKEN — your long‑lived access token
- IG_USER_ID     — the IG User ID (numeric) of the Business/Creator account

You can also paste these interactively when the app starts.

Notes on metrics
----------------
- As of Graph API v22 (April 2025), Meta introduced a unified `views` metric and began deprecating
  `plays` and some other fields. This tool will first try `views` and gracefully fall back to older
  metrics if needed. It will also compute derived KPIs like ER per view.

"""

from __future__ import annotations
import csv
import json
import os
import re
import sys
import time
from dataclasses import dataclass, asdict
from datetime import datetime
from typing import Dict, Iterable, List, Optional, Tuple

import requests

try:
    # Python 3.9+
    from zoneinfo import ZoneInfo
    LOCAL_TZ = os.getenv("LOCAL_TZ", "Asia/Jakarta")
    ZI = ZoneInfo(LOCAL_TZ)
except Exception:
    ZI = None

API_VERSION = os.getenv("IG_API_VERSION", "v22.0")
BASE_URL = f"https://graph.facebook.com/{API_VERSION}"

# -------- Helpers -------- #

class IGError(Exception):
    pass


def _sleep_backoff(retry: int) -> None:
    # basic exponential backoff with cap ~ 10s
    delay = min(10, (2 ** retry))
    time.sleep(delay)


def api_get(path: str, params: Dict[str, str]) -> dict:
    url = f"{BASE_URL}{path}"
    tries = 0
    while True:
        r = requests.get(url, params=params, timeout=60)
        if r.status_code == 200:
            return r.json()
        # rate limit 4xx handling
        if r.status_code in (429, 400, 401, 403, 500, 503):
            tries += 1
            try:
                payload = r.json()
            except Exception:
                payload = {"error": {"message": r.text}}
            err_msg = payload.get("error", {}).get("message", r.text)
            if tries <= 3:
                print(f"[warn] API error: {r.status_code} {err_msg} — retry {tries}...")
                _sleep_backoff(tries)
                continue
            raise IGError(f"API GET failed {r.status_code}: {err_msg}")
        r.raise_for_status()


def paginate(edge_path: str, params: Dict[str, str]) -> Iterable[dict]:
    """Generic paginator for Graph API edges returning {data, paging}.
    Yields items in `data` across pages.
    """
    after = None
    while True:
        effective = dict(params)
        if after:
            effective["after"] = after
        payload = api_get(edge_path, effective)
        for item in payload.get("data", []):
            yield item
        paging = payload.get("paging", {})
        cursors = paging.get("cursors", {})
        after = cursors.get("after")
        if not after:
            break

# -------- Data models -------- #

@dataclass
class ReelRow:
    media_id: str
    permalink: str
    caption: str
    timestamp_iso: str
    timestamp_local: str
    day_of_week: str
    hour_local: int
    like_count: Optional[int]
    comments_count: Optional[int]
    views: Optional[int]
    plays_legacy: Optional[int]
    impressions_legacy: Optional[int]
    reach: Optional[int]
    saved: Optional[int]
    shares: Optional[int]
    total_interactions: Optional[int]
    er_per_view_pct: Optional[float]

# -------- IG features -------- #

PROFILE_FIELDS = (
    "id,username,account_type,media_count,followers_count,follows_count,biography"
)

MEDIA_FIELDS = (
    "id,media_type,media_product_type,caption,permalink,thumbnail_url,media_url,"
    "timestamp,like_count,comments_count,is_comment_enabled"
)

INSIGHTS_PRIMARY = [
    "views",              # v22 unified metric
    "reach",
    "saved",
    "shares",
    "total_interactions",
]

# legacy / fallback metrics (older versions)
INSIGHTS_FALLBACK = [
    "impressions",
    "video_views",        # videos only (older)
    "plays",              # reels legacy
    "engagement",         # older aggregate
]


def get_profile(ig_user_id: str, token: str) -> dict:
    params = {"fields": PROFILE_FIELDS, "access_token": token}
    return api_get(f"/{ig_user_id}", params)


def iter_user_media(ig_user_id: str, token: str, limit: int = 100) -> Iterable[dict]:
    params = {
        "fields": MEDIA_FIELDS,
        "limit": str(limit),
        "access_token": token,
    }
    yield from paginate(f"/{ig_user_id}/media", params)


def filter_reels(media_items: Iterable[dict]) -> Iterable[dict]:
    for m in media_items:
        if m.get("media_type") == "VIDEO" and m.get("media_product_type") == "REELS":
            yield m


def get_media_insights(media_id: str, token: str) -> Dict[str, Optional[int]]:
    # Try primary metrics first (v22+), then fallback
    metrics_to_try = [INSIGHTS_PRIMARY, INSIGHTS_FALLBACK]
    out: Dict[str, Optional[int]] = {}
    for metric_list in metrics_to_try:
        metric_csv = ",".join(metric_list)
        try:
            payload = api_get(f"/{media_id}/insights", {
                "metric": metric_csv,
                "access_token": token,
            })
        except IGError as e:
            # Try next set
            continue
        data = payload.get("data", [])
        for obj in data:
            name = obj.get("name")
            values = obj.get("values") or []
            # media insights are lifetime → take first/last value
            if values:
                val = values[-1].get("value")
                # Some metrics can return objects; we store None if non-int
                out[name] = int(val) if isinstance(val, int) else None
        # If we got at least one of the requested metrics, stop trying next list
        if any(k in out for k in metric_list):
            break
    return out


def to_local(ts_iso: str) -> Tuple[str, str, int]:
    try:
        dt = datetime.fromisoformat(ts_iso.replace("Z", "+00:00"))
        if ZI:
            dt_local = dt.astimezone(ZI)
        else:
            dt_local = dt
        dow = dt_local.strftime("%a")
        return dt_local.isoformat(), dow, dt_local.hour
    except Exception:
        return ts_iso, "?", -1


def build_reel_row(m: dict, insights: Dict[str, Optional[int]]) -> ReelRow:
    ts_local, dow, hour = to_local(m.get("timestamp"))
    likes = m.get("like_count")
    comments = m.get("comments_count")

    # Derived ER per view: (likes + comments + saves + shares) / views
    views = insights.get("views")
    plays_legacy = insights.get("plays") or insights.get("video_views")
    impressions_legacy = insights.get("impressions")

    saves = insights.get("saved")
    shares = insights.get("shares")

    numerator = 0
    for part in (likes, comments, saves, shares):
        if isinstance(part, int):
            numerator += part
    er = None
    denom = views if isinstance(views, int) and views > 0 else (
        plays_legacy if isinstance(plays_legacy, int) and plays_legacy > 0 else None
    )
    if denom:
        er = round((numerator / denom) * 100.0, 2)

    return ReelRow(
        media_id=m.get("id", ""),
        permalink=m.get("permalink", ""),
        caption=(m.get("caption") or ""),
        timestamp_iso=m.get("timestamp", ""),
        timestamp_local=ts_local,
        day_of_week=dow,
        hour_local=hour,
        like_count=likes if isinstance(likes, int) else None,
        comments_count=comments if isinstance(comments, int) else None,
        views=views if isinstance(views, int) else None,
        plays_legacy=plays_legacy if isinstance(plays_legacy, int) else None,
        impressions_legacy=impressions_legacy if isinstance(impressions_legacy, int) else None,
        reach=insights.get("reach"),
        saved=saves,
        shares=shares,
        total_interactions=insights.get("total_interactions"),
        er_per_view_pct=er,
    )


# -------- Export & Analysis -------- #

def export_csv(rows: List[ReelRow], out_path: str) -> None:
    if not rows:
        print("[info] Tidak ada data untuk diekspor.")
        return
    fieldnames = list(asdict(rows[0]).keys())
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fieldnames)
        w.writeheader()
        for r in rows:
            w.writerow(asdict(r))
    print(f"[ok] CSV tersimpan: {out_path} (baris: {len(rows)})")


def quick_analytics(rows: List[ReelRow]) -> None:
    if not rows:
        print("[info] Tidak ada data untuk dianalisis.")
        return
    # Top 5 by views (or legacy plays)
    def view_key(r: ReelRow) -> int:
        if isinstance(r.views, int):
            return r.views
        if isinstance(r.plays_legacy, int):
            return r.plays_legacy
        return 0

    top = sorted(rows, key=view_key, reverse=True)[:5]
    print("\n== Top 5 Reel berdasarkan Views ==")
    for i, r in enumerate(top, 1):
        vv = r.views if r.views is not None else r.plays_legacy
        print(f"{i:>2}. {vv:>8} views | ER {r.er_per_view_pct or 0:.2f}% | {r.timestamp_local} | {r.permalink}")

    # Best hour-of-day by median views
    by_hour: Dict[int, List[int]] = {}
    for r in rows:
        v = view_key(r)
        if v > 0 and 0 <= r.hour_local <= 23:
            by_hour.setdefault(r.hour_local, []).append(v)

    def median(a: List[int]) -> float:
        s = sorted(a)
        n = len(s)
        if n == 0:
            return 0
        if n % 2 == 1:
            return float(s[n//2])
        return (s[n//2 - 1] + s[n//2]) / 2

    if by_hour:
        hour_stats = sorted(((h, median(vs), len(vs)) for h, vs in by_hour.items()), key=lambda x: x[1], reverse=True)
        print("\n== Jam Posting Terbaik (berdasarkan median views) ==")
        for h, med, cnt in hour_stats[:6]:
            print(f"Jam {h:02d}: median {int(med)} views (n={cnt})")

    # Hashtag frequency and performance
    hashtag_counts: Dict[str, int] = {}
    hashtag_views: Dict[str, List[int]] = {}
    tag_re = re.compile(r"#(\w+)")
    for r in rows:
        v = view_key(r)
        for tag in set(tag_re.findall(r.caption or "")):
            tag_lower = tag.lower()
            hashtag_counts[tag_lower] = hashtag_counts.get(tag_lower, 0) + 1
            if v > 0:
                hashtag_views.setdefault(tag_lower, []).append(v)
    if hashtag_counts:
        ranked = sorted(hashtag_counts.items(), key=lambda kv: kv[1], reverse=True)[:10]
        print("\n== Top 10 Hashtag (frekuensi kemunculan) ==")
        for tag, c in ranked:
            views_list = hashtag_views.get(tag, [])
            avg_v = int(sum(views_list)/len(views_list)) if views_list else 0
            print(f"#{tag:<20} dipakai {c:>3}x | avg views ~ {avg_v}")


# -------- Comments (optional, requires instagram_manage_comments) -------- #

def fetch_comments(media_id: str, token: str, limit: int = 100) -> List[dict]:
    try:
        items = list(paginate(f"/{media_id}/comments", {
            "fields": "id,text,username,timestamp,like_count",
            "limit": str(limit),
            "access_token": token,
        }))
        return items
    except IGError as e:
        print(f"[warn] Gagal mengambil komentar untuk {media_id}: {e}")
        return []


# -------- CLI -------- #

def require_creds() -> Tuple[str, str]:
    token = os.getenv("IG_ACCESS_TOKEN") or os.getenv("ACCESS_TOKEN") or ""
    user_id = os.getenv("IG_USER_ID") or ""
    if not token:
        token = input("Masukkan ACCESS_TOKEN (Instagram Graph API): ").strip()
    if not user_id:
        user_id = input("Masukkan IG_USER_ID (numerik): ").strip()
    return user_id, token


def menu() -> None:
    print("\n================ IG Reels Analyst CLI ================" )
    print("1. Lihat profil")
    print("2. Unduh semua insight Reels (CSV) + analisis cepat")
    print("3. List media terbaru (debug)")
    print("4. Ambil komentar untuk satu Reel (opsional permisi)")
    print("5. Keluar")


def main() -> None:
    print("Selamat datang di IG Reels Analyst CLI. 🚀 Siap bedah performa Reels Anda!")
    ig_user_id, token = require_creds()

    while True:
        try:
            menu()
            choice = input("Pilih menu [1-5]: ").strip()
            if choice == "1":
                prof = get_profile(ig_user_id, token)
                print(json.dumps(prof, indent=2, ensure_ascii=False))
            elif choice == "2":
                print("Mengambil daftar media…")
                media = list(iter_user_media(ig_user_id, token))
                reels = list(filter_reels(media))
                print(f"Ditemukan {len(reels)} Reels. Mengambil insights…")
                rows: List[ReelRow] = []
                for i, m in enumerate(reels, 1):
                    print(f"  [{i}/{len(reels)}] {m.get('id')} …", end="", flush=True)
                    ins = get_media_insights(m.get("id"), token)
                    row = build_reel_row(m, ins)
                    rows.append(row)
                    print(" done.")
                    time.sleep(0.2)  # being nice
                # export
                stamp = datetime.utcnow().strftime("%Y%m%d-%H%M%S")
                out = f"ig_reels_insights_{stamp}.csv"
                export_csv(rows, out)
                quick_analytics(rows)
            elif choice == "3":
                print("Menarik 20 media terbaru… (campur Reels/Foto/Carousel)")
                media = list(iter_user_media(ig_user_id, token, limit=20))
                print(json.dumps(media[:20], indent=2, ensure_ascii=False))
            elif choice == "4":
                media_id = input("Masukkan media_id Reel: ").strip()
                if not media_id:
                    print("media_id kosong.")
                    continue
                comments = fetch_comments(media_id, token)
                print(json.dumps(comments, indent=2, ensure_ascii=False))
            elif choice == "5":
                print("Sampai jumpa! Semoga ER Anda meroket. ✨")
                break
            else:
                print("Menu tidak dikenal. Coba lagi.")
        except IGError as e:
            print(f"[error] {e}")
        except KeyboardInterrupt:
            print("\nDibatalkan oleh pengguna.")
            break


if __name__ == "__main__":
    main()
