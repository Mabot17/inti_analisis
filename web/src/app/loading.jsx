import { GlobalLoading } from "@/widgets/GlobalLoading";

/**
 * What: berkas loading bawaan Next.js App Router untuk transisi antar halaman
 * Why: menampilkan indikator GlobalLoading dengan Logo INTI secara otomatis saat pergantian rute
 */
export default function Loading() {
  return <GlobalLoading layarPenuh />;
}
