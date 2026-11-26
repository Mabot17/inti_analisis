import { balasKomentarInstagram } from "./instagram";

/**
 * What: teruskan aksi balas komentar ke adapter platform yang sesuai
 * Why: menjaga router API komentar netral terhadap platform ketika Facebook, TikTok, dan YouTube ditambahkan
 */
export async function kirimBalasanKePlatform(platform, komentarEksternalId, pesan) {
  if (platform === "instagram") {
    return balasKomentarInstagram(komentarEksternalId, pesan);
  }
  throw new Error(`Balas komentar langsung untuk platform '${platform}' belum diaktifkan`);
}
