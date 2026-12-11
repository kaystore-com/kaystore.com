import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import apiHandler from './fonctions/api.mjs';
import { handleWhatsAppWebhook } from './bot-whatsapp.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 3000);
const MAX_BODY_BYTES = 30 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

async function readRequestBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      const error = new Error('Corps de requête trop volumineux.');
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function requestHeaders(req) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    const lower = name.toLowerCase();
    if (['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
         'te', 'trailer', 'transfer-encoding', 'upgrade'].includes(lower)) continue;
    headers.set(name, Array.isArray(value) ? value.join(', ') : String(value));
  }
  // Render terminates HTTPS before forwarding traffic to this Node process.
  if (req.headers['x-forwarded-proto']) {
    headers.set('x-forwarded-proto', String(req.headers['x-forwarded-proto']));
  }
  if (req.headers['x-forwarded-for']) {
    headers.set('x-forwarded-for', String(req.headers['x-forwarded-for']));
  }
  return headers;
}

async function sendApi(req, res) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const url = new URL(req.url || '/', `${protocol}://${host}`);
  const method = req.method || 'GET';
  const body = ['GET', 'HEAD'].includes(method) ? undefined : await readRequestBody(req);
  const init = { method, headers: requestHeaders(req) };
  if (body?.length) init.body = body;
  const webRequest = new Request(url, init);
  const response = await apiHandler(webRequest);

  res.statusCode = response.status;
  for (const [name, value] of response.headers) {
    if (name.toLowerCase() !== 'set-cookie') res.setHeader(name, value);
  }
  // Node 22 exposes getSetCookie(), preserving multiple session cookies correctly.
  const cookies = response.headers.getSetCookie?.() || [];
  if (cookies.length) res.setHeader('Set-Cookie', cookies);

  if (method === 'HEAD' || !response.body) return res.end();
  const data = Buffer.from(await response.arrayBuffer());
  res.setHeader('Content-Length', data.length);
  res.end(data);
}

async function sendStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  const target = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const info = await stat(target);
    if (!info.isFile()) throw new Error('Not a file');
    const data = await readFile(target);
    res.statusCode = 200;
    res.setHeader('Content-Type', MIME[path.extname(target).toLowerCase()] || 'application/octet-stream');
    res.setHeader('Content-Length', data.length);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Le service worker et le manifeste doivent toujours être revérifiés (mises à jour de l'application web).
    if (['sw.js', 'manifest.webmanifest'].includes(path.basename(target))) res.setHeader('Cache-Control', 'no-cache');
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
}

const server = createServer(async (req, res) => {
  try {
    if (await handleWhatsAppWebhook(req, res)) return;
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end('ok');
      return;
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      await sendApi(req, res);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method Not Allowed');
      return;
    }
    await sendStatic(req, res);
  } catch (error) {
    const status = error.statusCode || 500;
    if (!res.headersSent) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({
      error: status === 413 ? 'payload_too_large' : 'server_error',
      message: status === 413 ? 'La requête est trop volumineuse.' : 'Erreur interne du serveur.'
    }));
    if (status >= 500) console.error('server_error', error?.message || error);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`KAY-STORE listening on port ${PORT}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
