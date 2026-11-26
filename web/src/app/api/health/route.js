import mongoose from "mongoose";
import { connectDB } from "@/core/db";
import { ok, fail } from "@/core/api_response";

/**
 * What: endpoint pemeriksaan kesehatan server dan koneksi MongoDB Atlas
 * Why: memungkinkan pemantauan uptime Vercel dan konektivitas database tanpa mengekspos URI rahasia
 */
export async function GET() {
  try {
    await connectDB();
    return ok(
      { status: "sehat", database: mongoose.connection.name },
      "Layanan inti_analisis siap"
    );
  } catch (err) {
    return fail(`Database tidak tersedia: ${err.message}`, 503);
  }
}
