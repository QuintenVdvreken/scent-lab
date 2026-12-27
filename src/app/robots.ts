import type { MetadataRoute } from 'next';

/** Alleen de openbare pagina's horen in een zoekmachine; de app en geurkaarten niet. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/', disallow: ['/app', '/api/', '/auth/', '/reset'] } };
}
