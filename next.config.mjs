import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
/** @type {import('next').NextConfig} */
const config = {
  output: 'standalone',
  reactStrictMode: true,
  webpack: (cfg) => { cfg.resolve.alias['@'] = path.join(root, 'src'); return cfg; },
};
export default config;
