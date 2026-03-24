/**
 * File: tryon_proxy.mjs
 * Purpose: Local CORS proxy for tryon_tester.html — forwards requests to Replicate API
 * Layer: Infrastructure (Dev Tooling)
 * Domain: Testing
 *
 * Usage: node tests/tryon_proxy.mjs
 * Then open http://localhost:8787/tryon_tester.html
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 8787;

const MIME_TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

const server = http.createServer(async (req, res) => {
  // ── CORS headers for all responses ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Prefer');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // ── Proxy: /api/replicate/* → api.replicate.com/* ──
  if (req.url?.startsWith('/api/replicate/')) {
    const targetPath = req.url.replace('/api/replicate/', '');
    const targetUrl = `https://api.replicate.com/v1/${targetPath}`;

    console.log(`[proxy] ${req.method} ${targetUrl}`);

    try {
      let body = '';
      if (req.method === 'POST') {
        body = await new Promise((resolve) => {
          const chunks = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', () => resolve(Buffer.concat(chunks).toString()));
        });
      }

      const headers = {
        'Content-Type': 'application/json',
      };
      if (req.headers.authorization) {
        headers['Authorization'] = req.headers.authorization;
      }
      if (req.headers.prefer) {
        headers['Prefer'] = req.headers.prefer;
      }

      const resp = await fetch(targetUrl, {
        method: req.method,
        headers,
        body: req.method === 'POST' ? body : undefined,
      });

      const respBody = await resp.text();
      res.writeHead(resp.status, {
        'Content-Type': resp.headers.get('content-type') || 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(respBody);
    } catch (err) {
      console.error('[proxy] Error:', err.message);
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Proxy error', detail: err.message }));
    }
    return;
  }

  // ── Static file server ──
  let filePath = req.url === '/' ? '/tryon_tester.html' : req.url;
  filePath = path.join(__dirname, filePath);

  const ext = path.extname(filePath);
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  try {
    const content = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
});

server.listen(PORT, () => {
  console.log(`\n🚀 Try-On Proxy Server running at http://localhost:${PORT}`);
  console.log(`📂 Open: http://localhost:${PORT}/tryon_tester.html`);
  console.log(`🔄 Proxy: /api/replicate/* → api.replicate.com/v1/*\n`);
});
