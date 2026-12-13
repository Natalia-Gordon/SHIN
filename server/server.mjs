import compression from 'compression';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(process.env.PUBLIC_DIR || path.join(ROOT, 'public'));
const PORT = Number(process.env.PORT) || 8080;

// Contact form: the browser posts straight to a Google Apps Script web app (public by design) with an
// invisible reCAPTCHA Enterprise token. Both values are read at runtime and served from /config.json.
const CONTACT_FORM_ENDPOINT = process.env.CONTACT_FORM_ENDPOINT || '';
const RECAPTCHA_SITE_KEY = process.env.RECAPTCHA_SITE_KEY || '';
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(compression());
// One address per page for search engines: www.shin.org.il -> shin.org.il.
app.use((req, res, next) => {
  const host = req.hostname || '';
  if (host.startsWith('www.')) {
    res.redirect(301, `https://${host.slice(4)}${req.originalUrl}`);
    return;
  }
  next();
});

app.use((_req, res, next) => {
  res.set({
    'Content-Language': 'en',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  next();
});

app.get('/config.json', (_req, res) => {
  res
    .set('Cache-Control', 'no-cache')
    .json({ contactFormEndpoint: CONTACT_FORM_ENDPOINT, recaptchaSiteKey: RECAPTCHA_SITE_KEY });
});
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

const longCache = { maxAge: '30d', fallthrough: false };
app.use('/media', express.static(path.join(PUBLIC_DIR, 'media'), longCache));
app.use('/brand', express.static(path.join(PUBLIC_DIR, 'brand'), longCache));
app.use('/content', express.static(path.join(PUBLIC_DIR, 'content'), { maxAge: '5m', fallthrough: false }));
app.use(
  express.static(PUBLIC_DIR, {
    index: false,
    redirect: false,
    setHeaders(res, filePath) {
      if (/-[A-Z0-9]{8}\.(?:js|css)$/.test(filePath)) {
        res.set('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (/\.(?:txt|xml)$/.test(filePath)) {
        res.set('Cache-Control', 'public, max-age=3600');
      }
    },
  }),
);

// Pages are prerendered to <path>/index.html. Routes rendered in the browser (search) and unknown
// addresses get the client-side shell; unknown addresses also get a 404 status.
const CLIENT_ROUTES = new Set(['/search']);
const shellFile = existsSync(path.join(PUBLIC_DIR, 'index.csr.html'))
  ? path.join(PUBLIC_DIR, 'index.csr.html')
  : path.join(PUBLIC_DIR, 'index.html');

app.get('/{*path}', (req, res) => {
  if (req.path.length > 1 && req.path.endsWith('/')) {
    res.redirect(301, req.path.replace(/\/+$/, '') + req.url.slice(req.path.length));
    return;
  }
  let pagePath;
  try {
    pagePath = decodeURIComponent(req.path);
  } catch {
    res.status(400).end();
    return;
  }
  const prerendered = path.join(PUBLIC_DIR, pagePath, 'index.html');
  const insidePublic = prerendered.startsWith(PUBLIC_DIR + path.sep);
  res.set('Cache-Control', 'no-cache');
  if (insidePublic && existsSync(prerendered)) {
    res.sendFile(prerendered);
    return;
  }
  res.status(CLIENT_ROUTES.has(pagePath) ? 200 : 404).sendFile(shellFile);
});

if (!existsSync(path.join(PUBLIC_DIR, 'index.html'))) {
  console.warn(`index.html not found in ${PUBLIC_DIR}`);
}

app.listen(PORT, () => {
  console.log(`SHIN site listening on port ${PORT}. Contact form ${CONTACT_FORM_ENDPOINT && RECAPTCHA_SITE_KEY ? 'enabled' : 'disabled'}.`);
});
