"use client";

import { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/widgets/AppShell";
import { StatCard } from "@/widgets/StatCard";
import { useGlobalLoading } from "@/widgets/LoadingProvider";
import { PlatformBadge, StatusBadge } from "@/widgets/StatusBadge";
import { panggilApi } from "@/widgets/useApi";
import { formatAngka, formatTanggalWib } from "@/core/app_formatter";

/**
 * What: ubah jumlah byte menjadi string ukuran berkas yang mudah dibaca (KB/MB/GB)
 * Why: menampilkan kapasitas fisik tiap video/slide di kartu Media Vault tanpa rumus berulang
 */
function formatUkuranBytes(bytes) {
  const nilai = Number(bytes || 0);
  if (nilai <= 0) return "0 KB";
  if (nilai < 1024 * 1024) return `${(nilai / 1024).toFixed(0)} KB`;
  if (nilai < 1024 * 1024 * 1024) return `${(nilai / (1024 * 1024)).toFixed(2)} MB`;
  return `${(nilai / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * What: tentukan apakah nama berkas adalah video berdasarkan ekstensi
 * Why: kartu vault perlu memilih elemen <video> untuk mp4/mov/webm dan <img> untuk gambar/carousel
 */
function adalahBerkasVideo(namaBerkas) {
  return /\.(mp4|mov|webm)$/i.test(String(namaBerkas || ""));
}

/**
 * What: kartu pratinjau individual untuk satu postingan video, reel, carousel, atau gambar di Media Vault
 * Why: memisahkan state slide carousel dan perluasan caption per kartu agar rendering daftar kartu tetap rapi
 */
function KartuVaultItem({ item }) {
  const [indeksSlide, setIndeksSlide] = useState(0);
  const [captionPenuh, setCaptionPenuh] = useState(false);

  const arsip = item.arsip_media || null;
  const sudahTersimpan = arsip?.status === "tersimpan";
  const slideUrls = Array.isArray(item.slide_lokal_urls) ? item.slide_lokal_urls : [];
  const punyaMultiSlide = slideUrls.length > 1;
  const sumberAktif = punyaMultiSlide
    ? slideUrls[Math.min(indeksSlide, slideUrls.length - 1)]
    : item.media_lokal_url;
  const berkasAktif = punyaMultiSlide
    ? sumberAktif
    : arsip?.nama_berkas_utama || "";
  const posterUrl = item.thumb_lokal_url || item.thumbnail_url || "";

  return (
    <article className="bg-white border border-garis rounded-lg overflow-hidden flex flex-col justify-between">
      <div>
        {/* Area pemutar video / pratinjau media */}
        <div className="relative bg-slate-950 aspect-[9/12] max-h-80 w-full flex items-center justify-center overflow-hidden border-b border-garis">
          {sumberAktif && item.apakah_berkas_lokal_ada ? (
            adalahBerkasVideo(berkasAktif) ? (
              <video
                key={sumberAktif}
                controls
                preload="metadata"
                playsInline
                poster={posterUrl || undefined}
                className="w-full h-full object-contain bg-black"
              >
                <source src={sumberAktif} type="video/mp4" />
              </video>
            ) : (
              <img
                src={sumberAktif}
                alt={item.konten_judul_caption?.slice(0, 60) || "Media arsip"}
                className="w-full h-full object-cover"
              />
            )
          ) : posterUrl ? (
            <img
              src={posterUrl}
              alt={item.konten_judul_caption?.slice(0, 60) || "Thumbnail konten"}
              className="w-full h-full object-cover opacity-85"
            />
          ) : (
            <div className="text-xs text-slate-400 px-4 text-center">
              Pratinjau belum tersedia
            </div>
          )}

          {/* Badge pojok atas kiri & kanan */}
          <div className="absolute top-2 left-2 flex flex-wrap gap-1 pointer-events-none">
            <PlatformBadge platform={item.platform} />
            <StatusBadge teks={item.konten_format} nada="netral" />
            {item.risalah_kode && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-ink text-white">
                Risalah {item.risalah_kode}
              </span>
            )}
          </div>

          <div className="absolute top-2 right-2 flex flex-col items-end gap-1 pointer-events-none">
            {sudahTersimpan ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-sukses text-white">
                {item.apakah_berkas_lokal_ada ? "Tersimpan Lokal" : "Tercatat di Vault"}
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-waspada text-white">
                Belum Diarsip
              </span>
            )}
            {arsip?.ukuran_bytes ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-black/75 text-white tabular-nums">
                {formatUkuranBytes(arsip.ukuran_bytes)}
              </span>
            ) : null}
          </div>

          {punyaMultiSlide && (
            <div className="absolute bottom-2 inset-x-2 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  setIndeksSlide((prev) => (prev - 1 + slideUrls.length) % slideUrls.length)
                }
                className="px-2 py-1 text-[11px] font-medium rounded bg-black/75 text-white hover:bg-black"
              >
                Sebelum
              </button>
              <span className="px-2 py-0.5 text-[11px] rounded bg-black/75 text-white tabular-nums">
                Slide {indeksSlide + 1} / {slideUrls.length}
              </span>
              <button
                type="button"
                onClick={() => setIndeksSlide((prev) => (prev + 1) % slideUrls.length)}
                className="px-2 py-1 text-[11px] font-medium rounded bg-black/75 text-white hover:bg-black"
              >
                Berikut
              </button>
            </div>
          )}
        </div>

        {/* Detail metadata dan caption */}
        <div className="p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>{formatTanggalWib(item.konten_terbit_pada)}</span>
            <span className="font-mono">{item.konten_eksternal_id}</span>
          </div>

          <div>
            <p
              className={`text-xs text-ink leading-relaxed ${
                captionPenuh ? "" : "line-clamp-3"
              }`}
            >
              {item.konten_judul_caption || "(Tanpa caption)"}
            </p>
            {(item.konten_judul_caption || "").length > 130 && (
              <button
                type="button"
                onClick={() => setCaptionPenuh((v) => !v)}
                className="mt-1 text-[11px] font-medium text-primer hover:underline"
              >
                {captionPenuh ? "Ringkas caption" : "Lihat penuh"}
              </button>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-garis text-center">
            <div className="bg-kertas rounded p-1.5">
              <div className="text-[10px] text-slate-500">Views</div>
              <div className="text-xs font-semibold text-ink tabular-nums">
                {formatAngka(item.views)}
              </div>
            </div>
            <div className="bg-kertas rounded p-1.5">
              <div className="text-[10px] text-slate-500">Likes</div>
              <div className="text-xs font-semibold text-ink tabular-nums">
                {formatAngka(item.likes)}
              </div>
            </div>
            <div className="bg-kertas rounded p-1.5">
              <div className="text-[10px] text-slate-500">Komentar</div>
              <div className="text-xs font-semibold text-ink tabular-nums">
                {formatAngka(item.comments_count)}
              </div>
            </div>
            <div className="bg-kertas rounded p-1.5">
              <div className="text-[10px] text-slate-500">Saves</div>
              <div className="text-xs font-semibold text-ink tabular-nums">
                {formatAngka(item.saves)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer kartu */}
      <div className="px-3.5 py-2.5 bg-kertas border-t border-garis flex items-center justify-between gap-2 text-[11px]">
        {sudahTersimpan ? (
          <span className="text-slate-600 truncate">
            Metode:{" "}
            <strong className="text-ink">
              {arsip?.metode === "yt_dlp" ? "yt-dlp" : "Graph API"}
            </strong>
            {arsip?.jumlah_slide > 1 ? ` (${arsip.jumlah_slide} slide)` : ""}
          </span>
        ) : (
          <code className="text-[10px] text-slate-600 truncate">
            inti archive --id {item.konten_eksternal_id}
          </code>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {item.media_lokal_url && (
            <a
              href={item.media_lokal_url}
              download={`${arsip?.nama_folder || item.konten_eksternal_id}_${
                arsip?.nama_berkas_utama || "media.mp4"
              }`}
              className="font-medium text-ink hover:text-primer"
            >
              Unduh
            </a>
          )}
          {item.konten_permalink && (
            <a
              href={item.konten_permalink}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-primer hover:underline"
            >
              Buka IG
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/**
 * What: halaman Vault Video berisi daftar kartu pemutar arsip video, reel, dan carousel lokal INTISATU
 * Why: memverifikasi arsip big data konten dari engine dan memutar langsung berkas MP4 tersimpan lewat browser
 */
export default function HalamanVaultVideo() {
  const [platform, setPlatform] = useState("semua");
  const [status, setStatus] = useState("tersimpan");
  const [format, setFormat] = useState("semua");
  const [q, setQ] = useState("");
  const [urut, setUrut] = useState("terbaru");
  const [page, setPage] = useState(1);
  const [memuat, setMemuat] = useState(true);
  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    limit: 18,
    ringkasan: {
      total_konten: 0,
      total_tersimpan: 0,
      total_belum: 0,
      total_bytes: 0,
      total_yt_dlp: 0,
      total_graph_api: 0,
      mode_lokal: false,
    },
  });
  const { denganLoading } = useGlobalLoading();

  const muatVault = useCallback(async () => {
    await denganLoading("Memuat Media Vault...", async () => {
      setMemuat(true);
      const qs = new URLSearchParams({
        platform,
        status,
        format,
        q,
        urut,
        page: String(page),
        limit: "18",
      });
      const res = await panggilApi(`/api/vault?${qs.toString()}`);
      if (res.ok && res.data) {
        setData(res.data);
      }
      setMemuat(false);
    });
  }, [platform, status, format, q, urut, page, denganLoading]);

  useEffect(() => {
    muatVault();
  }, [muatVault]);

  const ringkasan = data.ringkasan || {};
  const totalHalaman = Math.max(Math.ceil((data.total || 0) / (data.limit || 18)), 1);
  const persenCakupan =
    ringkasan.total_konten > 0
      ? Math.round((ringkasan.total_tersimpan / ringkasan.total_konten) * 100)
      : 0;

  return (
    <AppShell
      judul="Vault Video"
      platform={platform}
      onChangePlatform={(v) => {
        setPlatform(v);
        setPage(1);
      }}
    >
      {/* Ringkasan kapasitas Media Vault */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          judul="Konten Tersimpan di Vault"
          nilai={formatAngka(ringkasan.total_tersimpan)}
          keterangan={`Dari ${formatAngka(ringkasan.total_konten)} konten (${persenCakupan}%)`}
          aksen="sukses"
        />
        <StatCard
          judul="Kapasitas Berkas Lokal"
          nilai={formatUkuranBytes(ringkasan.total_bytes)}
          keterangan={
            ringkasan.mode_lokal
              ? "Folder engine/arsip/vault aktif"
              : "Mode metadata (berkas fisik di PC engine)"
          }
          aksen="primer"
        />
        <StatCard
          judul="Sumber Unduhan"
          nilai={`${ringkasan.total_yt_dlp || 0} / ${ringkasan.total_graph_api || 0}`}
          keterangan="yt-dlp fallback / Graph API resmi"
        />
        <StatCard
          judul="Belum Diarsip"
          nilai={formatAngka(ringkasan.total_belum)}
          keterangan="CLI: poetry run inti archive --limit 150"
          aksen="waspada"
        />
      </section>

      {/* Filter tab status, pencarian, format, dan pengurutan */}
      <section className="bg-white border border-garis rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "tersimpan", label: `Tersimpan di Vault (${ringkasan.total_tersimpan || 0})` },
              { id: "semua", label: `Semua Konten (${ringkasan.total_konten || 0})` },
              { id: "belum", label: `Belum Diarsip (${ringkasan.total_belum || 0})` },
            ].map((tab) => {
              const aktif = status === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatus(tab.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                    aktif
                      ? "bg-primer text-white border-primer"
                      : "bg-white text-ink border-garis hover:bg-slate-50"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={muatVault}
            className="px-3 py-1.5 text-xs font-medium rounded border border-garis bg-white text-ink hover:bg-slate-50"
          >
            Muat Ulang Vault
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Cari caption, kode risalah, atau ID..."
            className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink lg:col-span-2"
          />
          <select
            value={format}
            onChange={(e) => {
              setFormat(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink"
          >
            <option value="semua">Semua Format</option>
            <option value="reel">Reel</option>
            <option value="video">Video</option>
            <option value="carousel">Carousel</option>
            <option value="image">Image</option>
          </select>
          <select
            value={urut}
            onChange={(e) => {
              setUrut(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-garis rounded bg-white text-ink"
          >
            <option value="terbaru">Urut: Terbit Terbaru</option>
            <option value="diarsip">Urut: Baru Diarsip</option>
            <option value="views">Urut: Views Tertinggi</option>
            <option value="likes">Urut: Likes Tertinggi</option>
            <option value="ukuran">Urut: Ukuran Berkas</option>
          </select>
        </div>
      </section>

      {/* Grid Card List Video */}
      {memuat ? (
        <div className="bg-white border border-garis rounded-lg p-8 text-center text-xs text-slate-500">
          Memuat daftar media vault...
        </div>
      ) : data.items.length === 0 ? (
        <div className="bg-white border border-garis rounded-lg p-8 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            Tidak ada item vault yang cocok dengan filter ini
          </p>
          <p className="text-xs text-slate-500">
            Coba ganti tab ke Semua Konten atau jalankan pengarsipan dari engine Python.
          </p>
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.items.map((item) => (
            <KartuVaultItem
              key={`${item.platform}-${item.konten_eksternal_id}`}
              item={item}
            />
          ))}
        </section>
      )}

      {/* Paginasi */}
      {totalHalaman > 1 && (
        <div className="flex items-center justify-between bg-white border border-garis rounded-lg px-4 py-2.5 text-xs">
          <span className="text-slate-600">
            Halaman {page} dari {totalHalaman} ({formatAngka(data.total)} item)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 border border-garis rounded disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalHalaman}
              onClick={() => setPage((p) => Math.min(totalHalaman, p + 1))}
              className="px-3 py-1 border border-garis rounded disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </AppShell>
  );
}
