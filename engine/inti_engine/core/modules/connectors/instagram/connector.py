"""What: implementasi PlatformConnector untuk Instagram Graph API menggunakan httpx
Why: mendukung penarikan semua tipe media, insights dengan fallback aman, serta komentar beserta replies"""

from __future__ import annotations

from typing import Any
import httpx

from inti_engine.core.modules.connectors.base import (
    AkunDTO,
    KomentarDTO,
    KontenDTO,
    PlatformConnector,
)
from inti_engine.core.modules.connectors.instagram.mapper import (
    ekstrak_nilai_insights,
    peta_komentar_ig,
    peta_konten_ig,
    peta_profil_ig,
)

METRIK_VIDEO_REELS = (
    "views,reach,likes,comments,shares,saved,total_interactions,"
    "ig_reels_video_view_total_time,ig_reels_avg_watch_time"
)
METRIK_FEED = "reach,likes,comments,shares,saved,total_interactions"
METRIK_CADANGAN = "views,reach,likes,comments,saved,shares"


class InstagramApiError(RuntimeError):
    """What: pengecualian khusus saat panggilan Instagram Graph API gagal
    Why: memisahkan pesan error API yang aman (tanpa token) untuk logging dan UI"""


class InstagramConnector(PlatformConnector):
    """What: konektor resmi Instagram Graph API yang mengimplementasikan PlatformConnector
    Why: menyediakan satu adapter bersih bagi modul sync untuk profil, media semua tipe, dan komentar"""

    platform = "instagram"

    def __init__(
        self,
        access_token: str,
        user_id: str,
        base_url: str = "https://graph.instagram.com",
        api_version: str = "v22.0",
        http_client: httpx.Client | None = None,
    ) -> None:
        """What: inisialisasi konektor IG dengan kredensial dan opsional httpx.Client injeksi untuk test
        Why: memungkinkan pengujian penuh via httpx.MockTransport tanpa jaringan sungguhan"""
        if not access_token or not user_id:
            raise ValueError("IG_ACCESS_TOKEN dan IG_USER_ID wajib diisi untuk memakai InstagramConnector")
        self.access_token = access_token
        self.user_id = user_id
        self.base_url = base_url.rstrip("/")
        self.api_version = api_version.strip("/")
        self._client_eksternal = http_client is not None
        self._client = http_client or httpx.Client(timeout=30.0)

    def tutup(self) -> None:
        """What: tutup koneksi HTTP internal bila klien dibuat oleh instance ini
        Why: mencegah kebocoran socket saat job selesai"""
        if not self._client_eksternal:
            self._client.close()

    def _bangun_url(self, endpoint: str) -> str:
        """What: susun URL lengkap endpoint Graph API dengan dukungan graph.facebook.com ber-versi
        Why: graph.facebook.com membutuhkan prefix versi API sementara graph.instagram.com langsung endpoint"""
        bersih = endpoint.lstrip("/")
        if "graph.facebook.com" in self.base_url and self.api_version:
            return f"{self.base_url}/{self.api_version}/{bersih}"
        return f"{self.base_url}/{bersih}"

    def _get_json(self, endpoint_atau_url: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        """What: kirim permintaan GET ke Graph API tanpa pernah menyertakan access_token di pesan error
        Why: menjamin keamanan token ketika terjadi HTTP 4xx/5xx atau gangguan jaringan"""
        if endpoint_atau_url.startswith("http://") or endpoint_atau_url.startswith("https://"):
            url = endpoint_atau_url
            query = dict(params or {})
        else:
            url = self._bangun_url(endpoint_atau_url)
            query = dict(params or {})
            query["access_token"] = self.access_token

        try:
            resp = self._client.get(url, params=query)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPStatusError as exc:
            detail = ""
            try:
                err_obj = exc.response.json().get("error") or {}
                detail = str(err_obj.get("message") or "")
            except Exception:
                detail = f"HTTP {exc.response.status_code}"
            raise InstagramApiError(
                f"Gagal memanggil IG API ({exc.response.status_code}): {detail}"
            ) from exc
        except httpx.HTTPError as exc:
            raise InstagramApiError(f"Gangguan jaringan saat memanggil IG API: {type(exc).__name__}") from exc

    def _post_json(self, endpoint: str, data: dict[str, Any]) -> dict[str, Any]:
        """What: kirim permintaan POST ke Graph API (mis. membalas komentar) dengan proteksi error aman
        Why: memusatkan permintaan tulis ke IG API tanpa membocorkan token di log"""
        url = self._bangun_url(endpoint)
        payload = {**data, "access_token": self.access_token}
        try:
            resp = self._client.post(url, data=payload)
            resp.raise_for_status()
            return resp.json()
        except httpx.HTTPStatusError as exc:
            raise InstagramApiError(f"Gagal POST ke IG API ({exc.response.status_code})") from exc
        except httpx.HTTPError as exc:
            raise InstagramApiError(f"Gangguan jaringan saat POST ke IG API: {type(exc).__name__}") from exc

    def ambil_profil(self) -> AkunDTO:
        """What: ambil informasi profil akun Instagram Business/Creator
        Why: menyesuaikan daftar field antara graph.instagram.com dan graph.facebook.com agar bebas error field"""
        fields = (
            "id,username,media_count,followers_count,follows_count,name,biography,website"
        )
        if "graph.instagram.com" in self.base_url:
            fields = f"account_type,{fields}"
        data = self._get_json(self.user_id, {"fields": fields})
        return peta_profil_ig(data)

    def ambil_insights_konten(
        self,
        media_id: str,
        media_type: str | None = None,
    ) -> dict[str, Any]:
        """What: ambil metrik insights untuk satu postingan dengan fallback metrik bila tipe lama menolak
        Why: metrik IG API berbeda antara VIDEO/REELS dan IMAGE/CAROUSEL_ALBUM serta versi lama"""
        kandidat = (
            [METRIK_VIDEO_REELS, METRIK_CADANGAN]
            if (media_type or "").upper() == "VIDEO"
            else [METRIK_FEED, METRIK_CADANGAN]
        )
        for daftar_metrik in kandidat:
            try:
                mentah = self._get_json(f"{media_id}/insights", {"metric": daftar_metrik})
                return ekstrak_nilai_insights(mentah)
            except InstagramApiError as exc:
                if "permission" in str(exc).lower() or "(#10)" in str(exc):
                    raise
                continue
        return {}

    def ambil_daftar_konten(
        self,
        limit: int = 50,
        dengan_insights: bool = True,
    ) -> list[KontenDTO]:
        """What: ambil seluruh media (VIDEO, IMAGE, CAROUSEL_ALBUM) berpaginasi beserta insights-nya
        Why: memperbaiki batas skrip lama yang sebelumnya mengabaikan postingan IMAGE dan CAROUSEL_ALBUM"""
        terkumpul: list[dict[str, Any]] = []
        cursor_after: str | None = None
        params_dasar: dict[str, Any] = {
            "fields": (
                "id,caption,media_type,media_product_type,media_url,thumbnail_url,"
                "children{id,media_type,media_url,thumbnail_url},"
                "permalink,timestamp,username,like_count,comments_count"
            ),
            "limit": min(max(limit, 1), 100),
        }

        while len(terkumpul) < limit:
            params_req = dict(params_dasar)
            if cursor_after:
                params_req["after"] = cursor_after
            halaman = self._get_json(f"{self.user_id}/media", params_req)
            entri = halaman.get("data") or []
            if not entri:
                break
            terkumpul.extend(entri)
            paging = halaman.get("paging") or {}
            cursor_after = (paging.get("cursors") or {}).get("after") if paging.get("next") else None
            if not cursor_after:
                break

        hasil: list[KontenDTO] = []
        izin_insights = dengan_insights
        for item in terkumpul[:limit]:
            insights: dict[str, Any] = {}
            if izin_insights and item.get("id"):
                try:
                    insights = self.ambil_insights_konten(str(item["id"]), item.get("media_type"))
                except InstagramApiError:
                    izin_insights = False
                    insights = {}
            hasil.append(
                peta_konten_ig(
                    item,
                    insights=insights,
                    akun_eksternal_id=self.user_id,
                )
            )
        return hasil

    def ambil_komentar(self, konten_eksternal_id: str) -> list[KomentarDTO]:
        """What: tarik seluruh komentar dan balasan (replies) untuk satu media IG berpaginasi
        Why: mengaktifkan inbox komentar asli (bukan sekadar angka comments_count)"""
        semua_komentar: list[KomentarDTO] = []
        cursor_after: str | None = None
        params_dasar = {
            "fields": (
                "id,text,username,timestamp,like_count,from,"
                "replies{id,text,username,timestamp,like_count,from}"
            ),
            "limit": 100,
        }

        while True:
            params_req = dict(params_dasar)
            if cursor_after:
                params_req["after"] = cursor_after
            halaman = self._get_json(f"{konten_eksternal_id}/comments", params_req)
            for item in halaman.get("data") or []:
                semua_komentar.extend(
                    peta_komentar_ig(item, konten_eksternal_id=konten_eksternal_id)
                )
            paging = halaman.get("paging") or {}
            cursor_after = (paging.get("cursors") or {}).get("after") if paging.get("next") else None
            if not cursor_after:
                break

        return semua_komentar

    def balas_komentar(self, komentar_eksternal_id: str, pesan: str) -> dict[str, Any]:
        """What: kirim balasan teks ke satu komentar Instagram lewat endpoint replies
        Why: membolehkan balasan komentar langsung dari CLI engine atau backend"""
        if not pesan.strip():
            raise ValueError("Teks balasan komentar tidak boleh kosong")
        return self._post_json(f"{komentar_eksternal_id}/replies", {"message": pesan.strip()})
