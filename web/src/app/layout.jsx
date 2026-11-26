import { Inter, IBM_Plex_Mono } from "next/font/google";
import { LoadingProvider } from "@/widgets/LoadingProvider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata = {
  title: "INTI Analisis — Command Center Multi-Platform",
  description: "Analitik konten, inbox komentar, CRM audiens, dan antrean produksi Manim INTISATU",
  robots: "noindex, nofollow",
  icons: {
    icon: "/assets/inti-logo-node-network.svg",
    shortcut: "/assets/favicon.ico",
    apple: "/assets/inti-logo-node-network.png",
  },
};

/**
 * What: root layout aplikasi Next.js beserta pemuatan font Inter dan IBM Plex Mono
 * Why: memastikan seluruh halaman memakai tipografi dan tema netral yang konsisten
 */
export default function RootLayout({ children }) {
  return (
    <html lang="id" className={`${inter.variable} ${ibmPlexMono.variable}`}>
      <body className="font-body antialiased bg-kertas text-ink min-h-screen">
        <LoadingProvider>{children}</LoadingProvider>
      </body>
    </html>
  );
}
