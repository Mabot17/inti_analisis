"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { GlobalLoading } from "./GlobalLoading";

const LoadingContext = createContext({
  sedangLoading: false,
  mulaiLoading: () => () => {},
  resetLoading: () => {},
  denganLoading: async (_pesan, fn) => fn(),
});

/**
 * What: provider React global yang merender overlay GlobalLoading penuh layar dengan penghitung referensi aman
 * Why: menyatukan kontrol loading layar penuh lintas navigasi dan request paralel tanpa berkedip atau macet
 */
export function LoadingProvider({ children }) {
  const pathname = usePathname();
  const [jumlahAktif, setJumlahAktif] = useState(0);
  const [pesan, setPesan] = useState("Menyelaraskan data analitik INTISATU...");
  const [navigasiAktif, setNavigasiAktif] = useState(false);
  const timerNavRef = useRef(null);

  useEffect(() => {
    setNavigasiAktif(false);
    if (timerNavRef.current) {
      clearTimeout(timerNavRef.current);
      timerNavRef.current = null;
    }
  }, [pathname]);

  const mulaiNavigasi = useCallback((pesanBaru = "Membuka halaman...") => {
    setPesan(pesanBaru);
    setNavigasiAktif(true);
    if (timerNavRef.current) clearTimeout(timerNavRef.current);
    timerNavRef.current = setTimeout(() => {
      setNavigasiAktif(false);
    }, 8000);
  }, []);

  const mulaiLoading = useCallback((pesanBaru = "Memuat data INTISATU...") => {
    setPesan(pesanBaru);
    setJumlahAktif((n) => n + 1);
    let sudahSelesai = false;
    return () => {
      if (sudahSelesai) return;
      sudahSelesai = true;
      setJumlahAktif((n) => Math.max(n - 1, 0));
    };
  }, []);

  const denganLoading = useCallback(
    async (pesanBaru, fn) => {
      const tutup = mulaiLoading(pesanBaru);
      try {
        return await fn();
      } finally {
        tutup();
      }
    },
    [mulaiLoading]
  );

  const resetLoading = useCallback(() => {
    setJumlahAktif(0);
    setNavigasiAktif(false);
  }, []);

  const sedangLoading = navigasiAktif || jumlahAktif > 0;

  const nilai = useMemo(
    () => ({
      sedangLoading,
      mulaiLoading,
      mulaiNavigasi,
      resetLoading,
      denganLoading,
    }),
    [sedangLoading, mulaiLoading, mulaiNavigasi, resetLoading, denganLoading]
  );

  return (
    <LoadingContext.Provider value={nilai}>
      {children}
      {sedangLoading ? <GlobalLoading layarPenuh pesan={pesan} /> : null}
    </LoadingContext.Provider>
  );
}

/**
 * What: hook untuk mengakses pengendali overlay GlobalLoading dari halaman atau komponen mana saja
 * Why: memudahkan halaman menampilkan penutup layar Logo INTISATU saat memuat data atau mengirim aksi
 */
export function useGlobalLoading() {
  return useContext(LoadingContext);
}
