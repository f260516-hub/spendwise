'use strict';
// HTTP layer: a small router, JSON handling, static files and security headers.

const fs = require('node:fs');
const path = require('node:path');
const { CATEGORIES, ValidationError, toCents, validateExpense, validateMonth } = require('./validate');
const { monthlySummary, trend, toCsv } = require('./reports');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MAX_BODY = 64 * 1024;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const UUID_RE = /^[0-9a-f-]{36}$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  const payload = status === 204 ? '' : isJson ? JSON.stringify(body) : body;
  res.writeHead(status, {
    'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'",
    ...headers,
  });
  res.end(payload);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) {
      return reject(new HttpError(415, 'Content-Type must be application/json'));
    }
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      // Drain (but don't buffer) oversized bodies so the client still gets a clean 413;
      // cut the connection only if the client keeps sending far past the limit.
      if (size > MAX_BODY * 16) req.destroy();
      else if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY) return reject(new HttpError(413, 'Request body too large'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch {
        reject(new HttpError(400, 'Malformed JSON'));
      }
    });
    req.on('error', reject);
  });
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function serveStatic(res, urlPath) {
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, data, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  });
}

function createApp(store) {
  const routes = [
    ['GET', /^\/api\/health$/, () => ({ status: 'ok' })],
    ['GET', /^\/api\/categories$/, () => CATEGORIES],
    [
      'GET',
      /^\/api\/expenses$/,
      ({ query }) => store.listExpenses({
        month: validateMonth(query.get('month') || undefined),
        category: query.get('category') || undefined,
        q: query.get('q') || undefined,
      }),
    ],
    [
      'POST',
      /^\/api\/expenses$/,
      async ({ req }) => [201, store.addExpense(validateExpense(await readJson(req)))],
    ],
    [
      'GET',
      /^\/api\/expenses\/([^/]+)$/,
      ({ params }) => store.getExpense(params[0]) || notFound(),
    ],
    [
      'PATCH',
      /^\/api\/expenses\/([^/]+)$/,
      async ({ req, params }) => {
        const fields = validateExpense(await readJson(req), { partial: true });
        return store.updateExpense(params[0], fields) || notFound();
      },
    ],
    [
      'DELETE',
      /^\/api\/expenses\/([^/]+)$/,
      ({ params }) => (store.deleteExpense(params[0]) ? [204, null] : notFound()),
    ],
    ['GET', /^\/api\/budgets$/, () => store.getBudgets()],
    [
      'PUT',
      /^\/api\/budgets\/([^/]+)$/,
      async ({ req, params }) => {
        const category = params[0];
        if (!CATEGORIES.includes(category)) throw new ValidationError({ category: 'unknown category' });
        const body = await readJson(req);
        const cents = toCents(body && body.amount);
        if (cents === null || cents < 0) throw new ValidationError({ amount: 'must be zero or a positive amount' });
        return store.setBudget(category, cents);
      },
    ],
    [
      'GET',
      /^\/api\/summary$/,
      ({ query }) => {
        const month = validateMonth(query.get('month') || undefined) || currentMonth();
        return {
          ...monthlySummary(store.data.expenses, store.getBudgets(), month),
          trend: trend(store.data.expenses, month, 6),
        };
      },
    ],
    [
      'GET',
      /^\/api\/export\.csv$/,
      ({ query }) => {
        const month = validateMonth(query.get('month') || undefined);
        const csv = toCsv(store.listExpenses({ month }));
        return [200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="expenses${month ? '-' + month : ''}.csv"` }];
      },
    ],
  ];

  function notFound() {
    throw new HttpError(404, 'Not found');
  }

  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (!url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
        return serveStatic(res, decodeURIComponent(url.pathname));
      }
      let pathMatched = false;
      for (const [method, pattern, fn] of routes) {
        const m = url.pathname.match(pattern);
        if (!m) continue;
        pathMatched = true;
        if (method !== req.method) continue;
        const params = m.slice(1).map(decodeURIComponent);
        if (pattern.source.includes('expenses\\/') && !UUID_RE.test(params[0])) notFound();
        const result = await fn({ req, params, query: url.searchParams });
        if (Array.isArray(result) && typeof result[0] === 'number') return send(res, result[0], result[1], result[2]);
        return send(res, 200, result);
      }
      throw new HttpError(pathMatched ? 405 : 404, pathMatched ? 'Method not allowed' : 'Not found');
    } catch (err) {
      if (err instanceof ValidationError) return send(res, 422, { error: 'validation_error', fields: err.errors });
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      console.error(err);
      return send(res, 500, { error: 'Internal server error' });
    }
  };
}

module.exports = { createApp };
