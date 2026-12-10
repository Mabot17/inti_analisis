/**
 * What: route khusus callback OAuth Facebook (/api/fb/callback) yang meneruskan ke handler callback bersama
 * Why: menyediakan endpoint HTTPS khusus Facebook pada domain ruang.intisatu.com dan vercel.app
 */
export { GET } from "@/app/api/ig/callback/route";
