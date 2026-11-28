import { Router } from 'express';

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const PAGE_CSP = "default-src 'none'; img-src 'self' https: data:; media-src 'self' https:; style-src 'unsafe-inline'; font-src 'self' https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'";
const NOT_FOUND = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found</title><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;color:#101828"><div style="text-align:center"><h1 style="font-size:64px;margin:0">404</h1><p style="color:#667085">This page doesn’t exist.</p></div>';

/**
 * Published sites, served to the public at /s/<slug>/<page>. Anonymous and read-only: a finished document per page, an ETag, a short public cache,
 * a CSP that forbids scripts entirely, and a generated robots.txt and sitemap.xml.
 */
export function siteRoutes({ design }) {
  const router = Router();
  const origin = (req) => `${req.protocol}://${req.get('host')}`;
  // Uploaded images, videos and fonts: addressed by a signed link, immutable, with byte ranges so video can seek.
  router.get(/^\/_a\/([0-9a-f-]{36})\/([A-Za-z0-9_-]{24})\/[^/]+$/, async (req, res, next) => {
    try {
      const file = await design.assetFile(req.params[0], req.params[1]);
      if (!file) return res.status(404).type('text/plain').send('Not found');
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
      let start = 0; let end = file.size - 1; let status = 200;
      if (range && file.size > 0) {
        start = range[1] === '' ? Math.max(0, file.size - Number(range[2])) : Number(range[1]);
        end = range[1] === '' || range[2] === '' ? file.size - 1 : Math.min(Number(range[2]), file.size - 1);
        if (start > end || start >= file.size) { res.set('Content-Range', `bytes */${file.size}`); return res.status(416).end(); }
        status = 206;
      }
      res.status(status).set({ 'Content-Type': file.mime, 'Accept-Ranges': 'bytes', 'Content-Length': String(file.size === 0 ? 0 : end - start + 1), ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${file.size}` } : {}),
        'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Access-Control-Allow-Origin': '*' });
      if (file.size === 0) return res.end();
      const stream = design.assetStream(file, { start, end }); stream.on('error', next); return stream.pipe(res);
    } catch (error) { return next(error); }
  });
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
