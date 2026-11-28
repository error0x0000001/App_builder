import { Router } from 'express';

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const PAGE_CSP = "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const NOT_FOUND = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#101828"><div style="text-align:center"><h1 style="font-size:64px;margin:0">404</h1><p style="color:#667085">This page doesn’t exist.</p></div>';

/**
 * Published sites, served to the public at /s/<slug>/<page>. Anonymous and read-only: a finished document per page, an ETag, a short public cache,
 * a CSP that forbids scripts entirely, and a generated robots.txt and sitemap.xml.
 */
export function siteRoutes({ design }) {
  const router = Router();
  const origin = (req) => `${req.protocol}://${req.get('host')}`;
  router.get(/^\/([a-z0-9-]+)\/robots\.txt$/, async (req, res) => {
    const slug = req.params[0]; if (!SLUG.test(slug) || !(await design.publishedPage(slug, '/'))) return res.status(404).type('text/plain').send('Not found');
    return res.type('text/plain').set('Cache-Control', 'public, max-age=300').send(`User-agent: *\nAllow: /\nSitemap: ${origin(req)}/s/${slug}/sitemap.xml\n`);
  });
  router.get(/^\/([a-z0-9-]+)\/sitemap\.xml$/, async (req, res) => {
    const slug = req.params[0]; const paths = SLUG.test(slug) ? await design.publishedPaths(slug) : [];
    if (!paths.length) return res.status(404).type('text/plain').send('Not found');
    const urls = paths.map((p) => `<url><loc>${origin(req)}/s/${slug}${p === '/' ? '/' : p}</loc></url>`).join('');
    return res.type('application/xml').set('Cache-Control', 'public, max-age=300').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
  });
  router.get(/^\/([a-z0-9-]+)(\/[a-z0-9-]*)?\/?$/, async (req, res) => {
    const slug = req.params[0]; const path = (req.params[1] ?? '/') || '/';
    const hit = SLUG.test(slug) ? await design.publishedPage(slug, path) : null;
    res.set({ 'Content-Security-Policy': PAGE_CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    if (!hit) return res.status(404).type('html').send(NOT_FOUND);
    res.set({ ETag: hit.etag, 'Cache-Control': 'public, max-age=30, stale-while-revalidate=300' });
    if (req.get('if-none-match') === hit.etag) return res.status(304).end();
    return res.type('html').send(hit.html);
  });
  return router;
}
