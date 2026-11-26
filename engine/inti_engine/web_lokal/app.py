"""What: aplikasi FastAPI + Jinja2 lokal khusus engine untuk memutar arsip video dan mengunduh tautan baru
Why: memberi INTISATU antarmuka browser lokal ringan yang sepenuhnya terisolasi dari folder web/ Next.js dan Vercel"""

from __future__ import annotations

import mimetypes
from pathlib import Path
from typing import Iterator
from urllib.parse import quote

from fastapi import FastAPI, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, StreamingResponse
from fastapi.templating import Jinja2Templates

from inti_engine.core.config import VAULT_FOLDER, muat_pengaturan
from inti_engine.core.modules.media_vault.downloader import arsipkan_dari_url
from inti_engine.database import ambil_db, buat_klien_mongo
from inti_engine.web_lokal.reader import cari_berkas_vault, muat_item_vault

TEMPLATE_DIR = Path(__file__).resolve().parent / "templates"


def _alirkan_potongan_berkas(berkas: Path, mulai: int, akhir: int, chunk: int = 65536) -> Iterator[bytes]:
    """What: generator streaming potongan byte berkas secara hemat memori
    Why: mendukung pemutaran video MP4 dan scrubbing durasi HTTP 206 di HTML5 player"""
    sisa = akhir - mulai + 1
    with berkas.open("rb") as f:
        f.seek(mulai)
        while sisa > 0:
            data = f.read(min(chunk, sisa))
            if not data:
                break
            sisa -= len(data)
            yield data


def buat_aplikasi_lokal(vault_root: Path = VAULT_FOLDER) -> FastAPI:
    """What: bangun instance FastAPI beserta route HTML Jinja2, API JSON, aksi unduh link, dan media streaming
    Why: memudahkan eksekusi CLI `inti web` maupun pengujian otomatis FastAPI TestClient dengan vault_root injeksi"""
    app = FastAPI(title="INTI Engine Vault Lokal", docs_url="/docs", redoc_url=None)
    app.state.vault_root = vault_root
    templates = Jinja2Templates(directory=str(TEMPLATE_DIR))

    @app.get("/api/health")
    def cek_sehat() -> JSONResponse:
        """What: laporkan status kesiapan server lokal engine beserta jalur vault aktif
        Why: endpoint kesehatan ringan untuk memverifikasi server lokal aktif"""
        return JSONResponse(
            {
                "status": "sehat",
                "mode": "engine_lokal",
                "vault_root": str(app.state.vault_root),
            }
        )

    @app.get("/api/arsip")
    def api_daftar_arsip(
        platform: str = "semua",
        format_konten: str = "semua",
        q: str = "",
        urut: str = "terbaru",
    ) -> JSONResponse:
        """What: kembalikan daftar arsip video/carousel lokal dari disk dalam format JSON
        Why: memungkinkan inspeksi terprogram dan integrasi skrip lintas platform lokal"""
        data = muat_item_vault(
            vault_root=app.state.vault_root,
            platform=platform,
            format_konten=format_konten,
            q=q,
            urut=urut,
        )
        return JSONResponse(data)

    @app.get("/", response_class=HTMLResponse)
    def halaman_beranda(
        request: Request,
        platform: str = "semua",
        format_konten: str = "semua",
        q: str = "",
        urut: str = "terbaru",
        pesan: str = "",
        status_aksi: str = "",
    ) -> HTMLResponse:
        """What: render halaman utama Card List Video arsip lokal memakai template Jinja2
        Why: menampilkan seluruh hasil arsip engine secara cepat dan terisolasi dari web/ Next.js"""
        hasil = muat_item_vault(
            vault_root=app.state.vault_root,
            platform=platform,
            format_konten=format_konten,
            q=q,
            urut=urut,
        )
        return templates.TemplateResponse(
            request=request,
            name="vault.html",
            context={
                "items": hasil["items"],
                "ringkasan": hasil["ringkasan"],
                "filter_platform": platform,
                "filter_format": format_konten,
                "filter_q": q,
                "filter_urut": urut,
                "pesan": pesan,
                "status_aksi": status_aksi,
            },
        )

    @app.post("/aksi/unduh-url")
    def aksi_unduh_url(
        url: str = Form(...),
        platform: str = Form("semua"),
    ) -> RedirectResponse:
        """What: terima tautan media dari form web lokal lalu unduh ke engine/arsip/vault/
        Why: memudahkan pengarsipan cepat tautan IG/TikTok/YouTube/FB langsung dari browser lokal"""
        tautan = url.strip()
        if not tautan:
            return RedirectResponse(
                url="/?status_aksi=gagal&pesan=" + quote("Tautan tidak boleh kosong"),
                status_code=303,
            )

        klien = None
        db = None
        try:
            pengaturan = muat_pengaturan()
            if pengaturan.mongodb_uri:
                try:
                    klien = buat_klien_mongo(pengaturan.mongodb_uri)
                    db = ambil_db(klien, pengaturan.mongodb_db_name)
                except Exception:
                    db = None

            hasil = arsipkan_dari_url(
                tautan,
                db=db,
                platform=None if platform == "semua" else platform,
                vault_root=app.state.vault_root,
            )
            teks = f"Berhasil disimpan ({hasil.get('platform', '-')}: {hasil.get('konten_eksternal_id', '-')})"
            return RedirectResponse(
                url="/?status_aksi=sukses&pesan=" + quote(teks),
                status_code=303,
            )
        except Exception as exc:
            return RedirectResponse(
                url="/?status_aksi=gagal&pesan=" + quote(f"Gagal mengunduh: {str(exc)[:140]}"),
                status_code=303,
            )
        finally:
            if klien is not None:
                klien.close()

    @app.get("/media/{platform}/{folder}/{berkas}")
    def layani_media(
        request: Request,
        platform: str,
        folder: str,
        berkas: str,
    ) -> StreamingResponse:
        """What: layani pemutaran video MP4 (termasuk HTTP 206 Range) dan gambar dari vault lokal
        Why: pemutar video HTML5 membutuhkan respons Partial Content agar timeline video bisa digeser"""
        try:
            target = cari_berkas_vault(
                platform,
                folder,
                berkas,
                vault_root=app.state.vault_root,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        if target is None:
            raise HTTPException(status_code=404, detail="Berkas arsip tidak ditemukan")

        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        ukuran = target.stat().st_size
        range_header = request.headers.get("range")

        if range_header and range_header.startswith("bytes="):
            bagian = range_header.replace("bytes=", "", 1).split("-")
            try:
                mulai = int(bagian[0]) if bagian[0] else 0
                akhir = int(bagian[1]) if len(bagian) > 1 and bagian[1] else ukuran - 1
            except ValueError as exc:
                raise HTTPException(status_code=416, detail="Header Range tidak valid") from exc

            if mulai < 0 or mulai >= ukuran or akhir >= ukuran or mulai > akhir:
                raise HTTPException(
                    status_code=416,
                    detail="Rentang byte di luar ukuran berkas",
                    headers={"Content-Range": f"bytes */{ukuran}"},
                )

            panjang = akhir - mulai + 1
            return StreamingResponse(
                _alirkan_potongan_berkas(target, mulai, akhir),
                status_code=206,
                media_type=content_type,
                headers={
                    "Content-Range": f"bytes {mulai}-{akhir}/{ukuran}",
                    "Accept-Ranges": "bytes",
                    "Content-Length": str(panjang),
                    "Cache-Control": "private, max-age=3600",
                },
            )

        return StreamingResponse(
            _alirkan_potongan_berkas(target, 0, max(ukuran - 1, 0)),
            status_code=200,
            media_type=content_type,
            headers={
                "Accept-Ranges": "bytes",
                "Content-Length": str(ukuran),
                "Cache-Control": "private, max-age=3600",
            },
        )

    return app
