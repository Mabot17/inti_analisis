import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { fail } from "@/core/api_response";
import { wajibLogin } from "@/core/auth";
import { cariVaultRoot } from "@/core/vault_path";

export const runtime = "nodejs";

const POLA_SEGMEN_AMAN = /^[A-Za-z0-9_.-]+$/;

const PETA_MIME = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

/**
 * What: validasi satu segmen path agar bebas path traversal atau karakter berbahaya
 * Why: mencegah akses berkas di luar direktori vault/ dari parameter URL
 */
function segmenAman(nilai) {
  if (!nilai || nilai === "." || nilai === ".." || nilai.includes("..")) return false;
  return POLA_SEGMEN_AMAN.test(nilai);
}

/**
 * What: layani streaming video MP4 atau gambar thumbnail/carousel dari folder Media Vault lokal
 * Why: mendukung HTML5 video player beserta HTTP 206 Partial Content untuk scrubbing durasi video
 */
export async function GET(request, context) {
  const sesi = await wajibLogin(request);
  if (!sesi) return fail("Sesi berakhir atau belum login", 401);

  const params = await context.params;
  const platform = String(params?.platform || "");
  const folder = String(params?.folder || "");
  const berkas = String(params?.berkas || "");

  if (!segmenAman(platform) || !segmenAman(folder) || !segmenAman(berkas)) {
    return fail("Parameter jalur media tidak valid", 400);
  }

  const vaultRoot = cariVaultRoot();
  const target = path.resolve(vaultRoot, platform, folder, berkas);
  const batasPrefix = vaultRoot.endsWith(path.sep) ? vaultRoot : vaultRoot + path.sep;
  if (!target.startsWith(batasPrefix)) {
    return fail("Akses jalur ditolak", 403);
  }

  if (!fs.existsSync(target)) {
    return fail("Berkas media lokal tidak ditemukan", 404);
  }

  const stat = fs.statSync(target);
  if (!stat.isFile()) {
    return fail("Target bukan berkas", 404);
  }

  const ext = path.extname(target).toLowerCase();
  const contentType = PETA_MIME[ext] || "application/octet-stream";
  const ukuranTotal = stat.size;
  const rangeHeader = request.headers.get("range");

  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const bagian = rangeHeader.replace("bytes=", "").split("-");
    const mulai = parseInt(bagian[0], 10);
    const akhir = bagian[1] ? parseInt(bagian[1], 10) : ukuranTotal - 1;

    if (Number.isNaN(mulai) || mulai >= ukuranTotal || akhir >= ukuranTotal || mulai > akhir) {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${ukuranTotal}` },
      });
    }

    const panjangPotongan = akhir - mulai + 1;
    const nodeStream = fs.createReadStream(target, { start: mulai, end: akhir });
    const webStream = Readable.toWeb(nodeStream);

    return new Response(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${mulai}-${akhir}/${ukuranTotal}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(panjangPotongan),
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const nodeStream = fs.createReadStream(target);
  const webStream = Readable.toWeb(nodeStream);
  return new Response(webStream, {
    status: 200,
    headers: {
      "Content-Length": String(ukuranTotal),
      "Accept-Ranges": "bytes",
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
