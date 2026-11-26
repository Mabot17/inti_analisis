/**
 * What: alias resmi route handler /auth/callback yang meneruskan ke logika callback OAuth Instagram
 * Why: mendukung URL callback https://<domain>/auth/callback pada pengaturan Meta for Developers
 */
export { GET } from "@/app/api/ig/callback/route";
