const bcrypt = require("bcryptjs");
const { adalahDbDev } = require("./lib/konteks");
const User = require("../src/models/User");
const Komentar = require("../src/models/Komentar");
const Audiens = require("../src/models/Audiens");
const KontenPost = require("../src/models/KontenPost");
const KontenAntrean = require("../src/models/KontenAntrean");
const { nextSequence, nextNomor } = require("../src/models/Counter");

/**
 * What: isi data contoh awal untuk database pengembangan (*_dev / *_test) secara aman dan idempoten
 * Why: menyediakan akun admin dev serta contoh komentar/antrean Kanban tanpa mengganggu data ekspor asli
 */
module.exports = {
  versi: "030_seed_dev",
  deskripsi: "Seed admin dev dan contoh antrean/komentar (khusus DB *_dev)",
  bolehDiulang: true,

  async jalankan({ namaDb, log }) {
    if (!adalahDbDev(namaDb)) {
      throw new Error(`Ditolak: database "${namaDb}" bukan *_dev / *_test`);
    }

    const sandiSeed = process.env.SEED_PASSWORD || "inti-dev-123";
    const hash = await bcrypt.hash(sandiSeed, 10);

    const adminAda = await User.findOne({ user_username: "admin" }).lean();
    if (!adminAda) {
      const uid = await nextSequence("users");
      await User.create({
        user_id: uid,
        user_username: "admin",
        user_nama: "Bung Admin",
        user_password_hash: hash,
        user_role: "admin",
        user_aktif: true,
      });
      log.ok("user dev 'admin' dibuat");
    } else {
      log.info("user dev 'admin' sudah ada (dilewati)");
    }

    const postContoh = await KontenPost.findOne({ platform: "instagram" })
      .sort({ views: -1 })
      .lean();
    const kontenIdContoh = postContoh ? postContoh.konten_eksternal_id : "contoh_ig_001";

    const komentarContoh = [
      {
        platform: "instagram",
        komentar_eksternal_id: "seed_kom_001",
        konten_eksternal_id: kontenIdContoh,
        pengomentar_username: "pembaca_intisatu",
        komentar_teks: "Bagaimana cara menerapkan tafakkur ini saat pikiran sedang kalut?",
        komentar_likes_count: 4,
        komentar_dibuat_pada: new Date("2025-09-16T08:00:00Z"),
        komentar_status: "baru",
      },
      {
        platform: "instagram",
        komentar_eksternal_id: "seed_kom_002",
        konten_eksternal_id: kontenIdContoh,
        pengomentar_username: "penjaga_hening",
        komentar_teks: "Kalimat tentang rasa dan akal di risalah ini sangat mengena.",
        komentar_likes_count: 2,
        komentar_dibuat_pada: new Date("2025-09-16T09:15:00Z"),
        komentar_status: "ide_konten",
      },
    ];

    for (const item of komentarContoh) {
      const ada = await Komentar.findOne({
        platform: item.platform,
        komentar_eksternal_id: item.komentar_eksternal_id,
      }).lean();
      if (!ada) {
        const kid = await nextSequence("komentars");
        await Komentar.create({ ...item, komentar_id: kid });
      }

      const kunciAudiens = `${item.platform}:${item.pengomentar_username}`;
      const adaAud = await Audiens.findOne({ audiens_kunci: kunciAudiens }).lean();
      if (!adaAud) {
        const aid = await nextSequence("audiens");
        await Audiens.create({
          audiens_id: aid,
          audiens_kunci: kunciAudiens,
          audiens_nama_tampil: item.pengomentar_username,
          platform_utama: item.platform,
          total_komentar: 1,
          terakhir_interaksi_pada: item.komentar_dibuat_pada,
        });
      }
    }
    log.ok("contoh komentar dan audiens dev siap");

    const jumlahAntrean = await KontenAntrean.countDocuments();
    if (jumlahAntrean === 0) {
      const kode1 = await nextNomor("konten_antreans", "ANT-", 4);
      const id1 = await nextSequence("konten_antreans_id");
      await KontenAntrean.create({
        antrean_id: id1,
        antrean_kode: kode1,
        antrean_judul: "Tafakkur Saat Pikiran Kalut (Balasan Komentar)",
        antrean_status: "ide",
        target_platforms: ["instagram", "tiktok", "youtube"],
        rasio: "9:16",
        risalah_kode: "0017",
        skrip_hook: "Mengapa pikiran tetap gelisah meski kita merasa sudah berpikir keras?",
        manim_scene: "balasan_komentar",
      });

      const kode2 = await nextNomor("konten_antreans", "ANT-", 4);
      const id2 = await nextSequence("konten_antreans_id");
      await KontenAntrean.create({
        antrean_id: id2,
        antrean_kode: kode2,
        antrean_judul: "OneMath: Matematika Lahir dari Rasa",
        antrean_status: "siap_render",
        target_platforms: ["instagram", "facebook", "tiktok", "youtube"],
        rasio: "9:16",
        risalah_kode: "0060",
        skrip_hook: "Sebelum limit dipelajari, hati sudah lebih dulu mengenal batas.",
        manim_scene: "diagram_onemath",
      });
      log.ok("contoh antrean Kanban Manim dev dibuat");
    }
  },
};
