'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 96 * 1024;
const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 12_000;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('İstek çok büyük.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Geçersiz JSON isteği.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function normalizeMessages(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_MESSAGES) {
    throw Object.assign(new Error('Mesaj geçmişi boş veya sınırın üzerinde.'), { statusCode: 400 });
  }

  const messages = input.map((item) => {
    if (!item || !['user', 'assistant', 'system'].includes(item.role) || typeof item.content !== 'string') {
      throw Object.assign(new Error('Mesaj biçimi geçersiz.'), { statusCode: 400 });
    }
    const content = item.content.trim();
    if (!content || content.length > MAX_MESSAGE_CHARS) {
      throw Object.assign(new Error('Mesaj boş veya çok uzun.'), { statusCode: 400 });
    }
    return { role: item.role, content };
  });

  if (messages[messages.length - 1].role !== 'user') {
    throw Object.assign(new Error('Son mesaj kullanıcı mesajı olmalı.'), { statusCode: 400 });
  }
  return messages;
}

function getAssistantText(payload) {
  const content = payload?.choices?.[0]?.message?.content ?? payload?.choices?.[0]?.text;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content.map((part) => typeof part === 'string' ? part : (part?.text || '')).join('').trim();
  }
  return '';
}

async function handleChat(req, res) {
  if (!process.env.LLAMA_API_URL) {
    return sendJson(res, 503, {
      error: 'LLaMA sunucusu henüz bağlanmadı. Sunucu ortamına LLAMA_API_URL eklenmeli.',
      code: 'llama_not_configured',
    });
  }

  let endpoint;
  try {
    endpoint = new URL(process.env.LLAMA_API_URL);
  } catch {
    return sendJson(res, 500, { error: 'LLAMA_API_URL geçerli bir URL değil.', code: 'invalid_endpoint' });
  }
  if (!['http:', 'https:'].includes(endpoint.protocol)) {
    return sendJson(res, 500, { error: 'LLaMA endpoint’i HTTP veya HTTPS olmalı.', code: 'invalid_endpoint' });
  }

  let body;
  try {
    body = await readJson(req);
  } catch (error) {
    return sendJson(res, error.statusCode || 400, { error: error.message || 'İstek okunamadı.' });
  }

  let messages;
  try {
    messages = normalizeMessages(body.messages);
  } catch (error) {
    return sendJson(res, error.statusCode || 400, { error: error.message });
  }

  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (process.env.LLAMA_API_KEY) headers.authorization = `Bearer ${process.env.LLAMA_API_KEY}`;

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: process.env.LLAMA_MODEL || 'llama-2',
        messages,
        stream: false,
      }),
      signal: AbortSignal.timeout(90_000),
    });

    if (!upstream.ok) {
      const status = upstream.status;
      return sendJson(res, status === 429 ? 429 : 502, {
        error: status === 429
          ? 'LLaMA sunucusu şu an meşgul. Biraz sonra tekrar deneyin.'
          : `LLaMA sunucusu isteği kabul etmedi (HTTP ${status}). Endpoint ve model ayarlarını kontrol edin.`,
        code: 'upstream_error',
      });
    }

    let payload;
    try {
      payload = await upstream.json();
    } catch {
      return sendJson(res, 502, { error: 'LLaMA sunucusundan okunabilir bir JSON yanıtı alınamadı.', code: 'invalid_upstream_response' });
    }

    const reply = getAssistantText(payload);
    if (!reply) {
      return sendJson(res, 502, { error: 'LLaMA sunucusu boş yanıt döndürdü.', code: 'empty_upstream_response' });
    }
    return sendJson(res, 200, { reply });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      return sendJson(res, 504, { error: 'LLaMA yanıtı zamanında gelmedi. Tekrar deneyin.', code: 'upstream_timeout' });
    }
    return sendJson(res, 502, { error: 'LLaMA sunucusuna erişilemiyor. Bağlantı adresini ve sunucunun çalıştığını kontrol edin.', code: 'upstream_unreachable' });
  }
}

function serveStatic(req, res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.resolve(PUBLIC_DIR, `.${decodeURIComponent(requested)}`);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    return sendJson(res, 404, { error: 'Sayfa bulunamadı.' });
  }

  fs.readFile(filePath, (error, data) => {
    if (error) return sendJson(res, 404, { error: 'Sayfa bulunamadı.' });
    res.writeHead(200, {
      'content-type': CONTENT_TYPES[path.extname(filePath)] || 'application/octet-stream',
      'cache-control': path.basename(filePath) === 'index.html' ? 'no-cache' : 'public, max-age=300',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    return sendJson(res, 400, { error: 'Geçersiz URL.' });
  }

  if (req.method === 'GET' && url.pathname === '/healthz') {
    return sendJson(res, 200, { status: 'ok' });
  }
  if (req.method === 'GET' && url.pathname === '/api/status') {
    return sendJson(res, 200, {
      configured: Boolean(process.env.LLAMA_API_URL),
      model: process.env.LLAMA_MODEL || 'llama-2',
    });
  }
  if (url.pathname === '/api/chat') {
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return sendJson(res, 405, { error: 'Bu endpoint POST bekliyor.' });
    }
    return handleChat(req, res);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    return sendJson(res, 405, { error: 'Bu istek desteklenmiyor.' });
  }
  return serveStatic(req, res, url.pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`LLaMA Sohbet hazır: http://0.0.0.0:${PORT}`);
});
