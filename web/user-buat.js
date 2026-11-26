const bcrypt = require("bcryptjs");
const { connectDB } = require("./src/core/db");
const User = require("./src/models/User");
const { nextSequence } = require("./src/models/Counter");

/**
 * What: utilitas CLI untuk membuat atau memperbarui akun admin dashboard secara aman
 * Why: menghindari registrasi publik terbuka sekaligus meniru `user-buat.js` di pas-crm
 */
async function main() {
  const [, , username, nama, role = "admin", password] = process.argv;
  if (!username || !nama || !password) {
    console.error("Pemakaian: npm run user:buat -- <username> \"<nama>\" <admin|editor> <password>");
    process.exit(1);
  }

  await connectDB();
  const hash = await bcrypt.hash(password, 10);
  const ada = await User.findOne({ user_username: username.trim() });

  if (ada) {
    ada.user_nama = nama.trim();
    ada.user_role = role;
    ada.user_password_hash = hash;
    ada.user_aktif = true;
    await ada.save();
    console.log(`[user] Akun '${username}' diperbarui.`);
  } else {
    const uid = await nextSequence("users");
    await User.create({
      user_id: uid,
      user_username: username.trim(),
      user_nama: nama.trim(),
      user_password_hash: hash,
      user_role: role,
      user_aktif: true,
    });
    console.log(`[user] Akun '${username}' dibuat (user_id=${uid}).`);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("[user] GAGAL:", err.message);
  process.exit(1);
});
