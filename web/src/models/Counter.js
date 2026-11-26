const mongoose = require("mongoose");

/**
 * What: koleksi counter numerik atomik untuk ID dan nomor dokumen berurutan ala pas-crm
 * Why: menggantikan ObjectId acak dengan angka/kode berurut yang mudah dibaca operator
 */
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false, collection: "counters" }
);

const Counter = mongoose.models.Counter || mongoose.model("Counter", counterSchema);

/**
 * What: naikkan dan kembalikan nilai urutan numerik berikutnya secara atomik
 * Why: menjamin tidak ada tabrakan nomor urut saat beberapa request paralel berjalan
 */
async function nextSequence(nama) {
  const doc = await Counter.findByIdAndUpdate(
    nama,
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );
  return doc.seq;
}

/**
 * What: buat nomor kode berawalan prefix dan padding nol (mis. ANT-0001)
 * Why: memberikan identitas ringkas pada antrean konten dan eksperimen
 */
async function nextNomor(nama, prefix, lebar = 4) {
  const seq = await nextSequence(nama);
  return `${prefix}${String(seq).padStart(lebar, "0")}`;
}

module.exports = { Counter, nextSequence, nextNomor };
