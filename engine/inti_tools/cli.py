"""What: antarmuka baris perintah (CLI) terpadu untuk engine inti_analisis lewat Poetry
Why: menyediakan satu pintu eksekusi operasional lokal (check-env, db-init, import-exports, cek-ig, sync)"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from typing import Sequence

from inti_engine.core.config import REPO_ROOT, muat_pengaturan
from inti_engine.core.modules.connectors.instagram.connector import (
    InstagramApiError,
    InstagramConnector,
)
from inti_engine.core.modules.media_vault.downloader import (
    arsipkan_daftar_url,
    arsipkan_koleksi,
)
from inti_engine.core.modules.sync.import_exports import impor_arsip_exports
from inti_engine.core.modules.sync.service import sinkron_kanal
from inti_engine.database import ambil_db, buat_klien_mongo, pastikan_indeks


def _perintah_check_env() -> int:
    """What: cetak status kesiapan konfigurasi dalam bentuk JSON aman tanpa nilai rahasia
    Why: memungkinkan verifikasi cepat .env dan path korpus INTI tanpa risiko membocorkan token"""
    pengaturan = muat_pengaturan()
    print(json.dumps(pengaturan.ringkasan_aman(), indent=2, ensure_ascii=False))
    return 0


def _perintah_db_init() -> int:
    """What: inisialisasi database MongoDB target beserta seluruh koleksi dan indeks uniknya
    Why: membuat database baru inti_analisis secara idempoten sebelum sinkronisasi berjalan"""
    pengaturan = muat_pengaturan()
    if not pengaturan.mongodb_uri:
        print("MONGODB_URI belum diisi di .env", file=sys.stderr)
        return 1
    klien = buat_klien_mongo(pengaturan.mongodb_uri)
    try:
        db = ambil_db(klien, pengaturan.mongodb_db_name)
        indeks = pastikan_indeks(db)
        print(
            json.dumps(
                {
                    "database": pengaturan.mongodb_db_name,
                    "koleksi_siap": sorted(list(indeks.keys())),
                    "total_koleksi": len(db.list_collection_names()),
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        return 0
    finally:
        klien.close()


def _perintah_import_exports() -> int:
    """What: impor seluruh arsip JSON historis dari folder exports/ ke MongoDB
    Why: mengisi data awal konten_posts dan konten_snapshots dari rekaman Agustus-September 2025"""
    pengaturan = muat_pengaturan()
    if not pengaturan.mongodb_uri:
        print("MONGODB_URI belum diisi di .env", file=sys.stderr)
        return 1
    exports_dir = REPO_ROOT / "exports"
    klien = buat_klien_mongo(pengaturan.mongodb_uri)
    try:
        db = ambil_db(klien, pengaturan.mongodb_db_name)
        pastikan_indeks(db)
        hasil = impor_arsip_exports(db, exports_dir)
        print(json.dumps(hasil, indent=2, ensure_ascii=False))
        return 0
    finally:
        klien.close()


def _buat_konektor_ig() -> InstagramConnector:
    """What: bangun InstagramConnector dari PengaturanEngine yang aktif
    Why: menghindari pengulangan pembacaan konfigurasi IG di perintah cek-ig dan sync"""
    pengaturan = muat_pengaturan()
    if not pengaturan.ig_access_token or not pengaturan.ig_user_id:
        raise ValueError("IG_ACCESS_TOKEN dan IG_USER_ID di .env masih kosong")
    return InstagramConnector(
        access_token=pengaturan.ig_access_token,
        user_id=pengaturan.ig_user_id,
        base_url=pengaturan.ig_api_base_url,
        api_version=pengaturan.ig_api_version,
    )


def _perintah_cek_ig() -> int:
    """What: uji koneksi IG Graph API secara aman dengan hanya mencetak username, followers, dan media_count
    Why: memverifikasi validitas token tanpa mencetak kredensial ke terminal"""
    try:
        konektor = _buat_konektor_ig()
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    try:
        profil = konektor.ambil_profil()
        print(
            json.dumps(
                {
                    "platform": profil.platform,
                    "username": profil.akun_username,
                    "followers": profil.followers,
                    "media_count": profil.media_count,
                },
                indent=2,
                ensure_ascii=False,
            )
        )
        return 0
    except InstagramApiError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    finally:
        konektor.tutup()


def _perintah_sync(
    platform: str,
    limit: int,
    tanpa_komentar: bool,
    tanpa_arsip: bool = False,
) -> int:
    """What: jalankan sinkronisasi platform target ke database MongoDB dan arsipkan medianya ke vault lokal
    Why: menjaga arsip lokal engine/arsip/vault/ selalu terisi penuh setiap kali engine dijalankan"""
    if platform != "instagram":
        print(
            f"Adapter platform '{platform}' belum diaktifkan; baru slot ekspansi di connectors/.",
            file=sys.stderr,
        )
        return 1

    pengaturan = muat_pengaturan()
    if not pengaturan.mongodb_uri:
        print("MONGODB_URI belum diisi di .env", file=sys.stderr)
        return 1

    try:
        konektor = _buat_konektor_ig()
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    klien = buat_klien_mongo(pengaturan.mongodb_uri)
    try:
        db = ambil_db(klien, pengaturan.mongodb_db_name)
        pastikan_indeks(db)
        ringkasan = sinkron_kanal(
            db,
            konektor,
            limit_konten=limit,
            dengan_komentar=not tanpa_komentar,
        )
        if not tanpa_arsip:
            ringkasan["arsip_vault"] = arsipkan_koleksi(
                db,
                platform=platform,
                limit=0,
            )
        print(json.dumps(ringkasan, indent=2, ensure_ascii=False))
        return 0
    except InstagramApiError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    finally:
        konektor.tutup()
        klien.close()


def _bangun_parser() -> argparse.ArgumentParser:
    """What: susun parser argumen CLI beserta sub-perintah operasional engine
    Why: menjaga konsistensi bantuan penggunaan terminal dan perluasan sub-perintah tiap fase"""
    parser = argparse.ArgumentParser(
        prog="inti",
        description="CLI lokal engine analitik multi-platform & Manim INTISATU",
    )
    sub = parser.add_subparsers(dest="perintah")

    sub.add_parser(
        "check-env",
        help="Periksa status konfigurasi lokal tanpa menampilkan kredensial rahasia",
    )
    sub.add_parser(
        "db-init",
        help="Buat database, koleksi, dan indeks unik MongoDB secara idempoten",
    )
    sub.add_parser(
        "import-exports",
        help="Impor 15 berkas arsip JSON dari exports/ ke MongoDB",
    )
    sub.add_parser(
        "cek-ig",
        help="Uji koneksi Instagram Graph API secara aman",
    )
    sync_parser = sub.add_parser(
        "sync",
        help="Tarik data profil, semua tipe media, insights, dan komentar ke MongoDB",
    )
    sync_parser.add_argument(
        "--platform",
        choices=("instagram", "facebook", "tiktok", "youtube"),
        default="instagram",
        help="Platform target sinkronisasi",
    )
    sync_parser.add_argument(
        "--limit",
        type=int,
        default=50,
        help="Batas jumlah postingan yang disinkronkan",
    )
    sync_parser.add_argument(
        "--tanpa-komentar",
        action="store_true",
        help="Lewati penarikan detail teks komentar",
    )
    sync_parser.add_argument(
        "--tanpa-arsip",
        action="store_true",
        help="Lewati pengarsipan otomatis ke engine/arsip/vault/",
    )

    archive_parser = sub.add_parser(
        "archive",
        help="Unduh semua media video/gambar/carousel dan tautan lintas platform ke engine/arsip/vault/",
    )
    archive_parser.add_argument(
        "--platform",
        choices=("semua", "instagram", "facebook", "tiktok", "youtube"),
        default="semua",
        help="Platform target pengarsipan media (bawaan: semua)",
    )
    archive_parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Jumlah maksimal konten terbaru yang diarsipkan (0 = semua tanpa batas)",
    )
    archive_parser.add_argument(
        "--id",
        dest="konten_id",
        default=None,
        help="Arsipkan satu konten tertentu berdasarkan konten_eksternal_id",
    )
    archive_parser.add_argument(
        "--url",
        dest="urls",
        action="append",
        default=[],
        help="Unduh langsung tautan IG/TikTok/YouTube/FB atau media ke vault (boleh diulang)",
    )
    archive_parser.add_argument(
        "--file",
        dest="file_url",
        default=None,
        help="Berkas teks berisi daftar tautan lintas platform (satu URL per baris)",
    )
    archive_parser.add_argument(
        "--jeda",
        type=float,
        default=1.5,
        help="Jeda detik antar unduhan remote agar aman dari batas rate",
    )

    web_parser = sub.add_parser(
        "web",
        help="Jalankan antarmuka web lokal FastAPI + Jinja2 khusus engine (terisolasi dari Vercel/web/)",
    )
    web_parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="Alamat bind server lokal (bawaan: 127.0.0.1)",
    )
    web_parser.add_argument(
        "--port",
        type=int,
        default=8088,
        help="Port HTTP web lokal engine (bawaan: 8088)",
    )
    return parser


def _perintah_archive(
    platform: str,
    limit: int,
    konten_id: str | None,
    jeda: float,
    urls: Sequence[str] = (),
    file_url: str | None = None,
) -> int:
    """What: jalankan modul media_vault untuk mengunduh seluruh koleksi maupun daftar link lintas platform ke engine/arsip/vault
    Why: membangun bank data media lokal yang utuh agar siap dipakai untuk analisis maupun cross-posting"""
    daftar_url = [str(u).strip() for u in urls if str(u).strip()]
    if file_url:
        berkas = Path(file_url)
        if not berkas.is_file():
            print(f"Berkas daftar tautan tidak ditemukan: {berkas}", file=sys.stderr)
            return 1
        daftar_url.extend(
            baris.strip()
            for baris in berkas.read_text(encoding="utf-8").splitlines()
            if baris.strip() and not baris.strip().startswith("#")
        )

    pengaturan = muat_pengaturan()
    if not pengaturan.mongodb_uri and not daftar_url:
        print("MONGODB_URI belum diisi di .env", file=sys.stderr)
        return 1

    klien = buat_klien_mongo(pengaturan.mongodb_uri) if pengaturan.mongodb_uri else None
    try:
        db = None
        if klien is not None:
            db = ambil_db(klien, pengaturan.mongodb_db_name)
            pastikan_indeks(db)

        if daftar_url:
            hasil = arsipkan_daftar_url(
                daftar_url,
                db=db,
                platform=None if platform == "semua" else platform,
                jeda_detik=jeda,
            )
        else:
            hasil = arsipkan_koleksi(
                db,
                platform=platform,
                limit=limit,
                konten_id=konten_id,
                jeda_detik=jeda,
            )
        print(json.dumps(hasil, indent=2, ensure_ascii=False))
        return 0
    finally:
        if klien is not None:
            klien.close()


def _perintah_web(host: str, port: int) -> int:
    """What: luncurkan server FastAPI + Jinja2 lokal khusus engine untuk memutar vault di browser PC
    Why: memberi fokus penuh pengembangan engine tanpa bergantung pada Next.js ataupun deployment Vercel"""
    import uvicorn
    from inti_engine.web_lokal.app import buat_aplikasi_lokal

    aplikasi = buat_aplikasi_lokal()
    uvicorn.run(aplikasi, host=host, port=port, log_level="info")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    """What: titik masuk utama skrip console `inti` yang terdaftar di pyproject.toml
    Why: mengarahkan sub-perintah pengguna ke handler masing-masing dengan exit code standar"""
    parser = _bangun_parser()
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.perintah == "check-env":
        return _perintah_check_env()
    if args.perintah == "db-init":
        return _perintah_db_init()
    if args.perintah == "import-exports":
        return _perintah_import_exports()
    if args.perintah == "cek-ig":
        return _perintah_cek_ig()
    if args.perintah == "sync":
        return _perintah_sync(args.platform, args.limit, args.tanpa_komentar, args.tanpa_arsip)
    if args.perintah == "archive":
        return _perintah_archive(
            args.platform,
            args.limit,
            args.konten_id,
            args.jeda,
            urls=args.urls,
            file_url=args.file_url,
        )
    if args.perintah == "web":
        return _perintah_web(args.host, args.port)

    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
