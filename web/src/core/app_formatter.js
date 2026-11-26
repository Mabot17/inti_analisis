/**
 * What: kumpulan fungsi pemformat angka, durasi tonton, persentase, dan tanggal WIB
 * Why: menjaga tampilan angka monospaced dan tanggal konsisten di seluruh tabel dan kartu KPI
 */

/**
 * What: format angka bulat dengan pemisah ribuan Indonesia (mis. 12.450)
 * Why: memudahkan pembacaan angka views, reach, dan interaksi di dashboard
 */
export function formatAngka(nilai) {
  const n = Number(nilai || 0);
  if (!Number.isFinite(n)) return "0";
  return new Intl.NumberFormat("id-ID").format(Math.round(n));
}

/**
 * What: format angka ringkas untuk label grafik (mis. 1,2 rb / 3,4 jt)
 * Why: mencegah teks sumbu grafik menumpuk saat angka membesar
 */
export function formatRingkas(nilai) {
  const n = Number(nilai || 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} jt`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)} rb`;
  return String(Math.round(n));
}

/**
 * What: format persentase engagement rate dengan dua angka di belakang koma
 * Why: menstandarkan pembacaan ER% lintas platform
 */
export function formatPersen(nilai) {
  const n = Number(nilai || 0);
  if (!Number.isFinite(n)) return "0,00%";
  return `${n.toFixed(2).replace(".", ",")}%`;
}

/**
 * What: format rata-rata durasi tonton dalam detik
 * Why: membandingkan daya tahan tonton antar Reels/Shorts secara ringkas
 */
export function formatDetik(nilai) {
  const n = Number(nilai || 0);
  if (!Number.isFinite(n) || n <= 0) return "-";
  return `${n.toFixed(1)} dtk`;
}

/**
 * What: format tanggal ISO/Date ke waktu lokal Asia/Jakarta ringkas
 * Why: menyamakan tampilan waktu terbit dan komentar dengan zona waktu audiens utama
 */
export function formatTanggalWib(nilai) {
  if (!nilai) return "-";
  const d = new Date(nilai);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
