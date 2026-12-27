import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
/* Vaste beveiligingsheaders. Alleen met EMBED_COOKIES=1 mag een andere site de app in een iframe tonen. */
const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), payment=(), microphone=(self)' },
  ...(process.env.EMBED_COOKIES === '1' ? [] : [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" }]),
];
/** @type {import('next').NextConfig} */
const config = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers: security }],
  /* Foto's voor het geurdagboek en moodboard gaan via server actions (al verkleind in de browser). */
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  webpack: (cfg) => { cfg.resolve.alias['@'] = path.join(root, 'src'); return cfg; },
};
export default config;
