'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createApp } = require('../src/app');
const { Store } = require('../src/store');

async function startServer(store = new Store(null)) {
  const server = http.createServer(createApp(store));
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = undefined; }
    return { status: res.status, json, text, headers: res.headers };
  };
  return { server, call, close: () => new Promise((r) => server.close(r)) };
}

const lunch = { amount: 12.5, category: 'food', date: '2026-12-05', description: 'Lunch with friends' };

test('expense CRUD lifecycle', async (t) => {
  const { call, close } = await startServer();
  t.after(close);

  const created = await call('POST', '/api/expenses', lunch);
  assert.equal(created.status, 201);
  assert.equal(created.json.amountCents, 1250);
  const id = created.json.id;

  assert.equal((await call('GET', `/api/expenses/${id}`)).json.description, 'Lunch with friends');

  const patched = await call('PATCH', `/api/expenses/${id}`, { amount: 15 });
  assert.equal(patched.json.amountCents, 1500);
  assert.equal(patched.json.category, 'food');

  assert.equal((await call('DELETE', `/api/expenses/${id}`)).status, 204);
  assert.equal((await call('GET', `/api/expenses/${id}`)).status, 404);
  assert.equal((await call('DELETE', `/api/expenses/${id}`)).status, 404);
});

test('validation and protocol errors', async (t) => {
  const { call, close } = await startServer();
  t.after(close);

  const bad = await call('POST', '/api/expenses', { ...lunch, amount: 0, date: '2026-02-30' });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.json.fields).sort(), ['amount', 'date']);

  assert.equal((await call('POST', '/api/expenses', '{not json')).status, 400);
  assert.equal((await call('POST', '/api/expenses', lunch, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await call('POST', '/api/expenses', { description: 'x'.repeat(70000) })).status, 413);
  assert.equal((await call('PUT', '/api/expenses')).status, 405);
  assert.equal((await call('GET', '/api/nope')).status, 404);
  assert.equal((await call('GET', '/api/expenses/not-a-uuid')).status, 404);
  assert.equal((await call('GET', '/api/expenses?month=2026-13')).status, 422);
});

test('filtering, search, summary and budgets', async (t) => {
  const { call, close } = await startServer();
  t.after(close);
  const items = [
    { amount: 10, category: 'food', date: '2026-12-01', description: 'Breakfast' },
    { amount: 40, category: 'food', date: '2026-12-02', description: 'Groceries' },
    { amount: 5, category: 'transport', date: '2026-12-02', description: 'Bus ticket' },
    { amount: 300, category: 'rent', date: '2026-11-01', description: 'Hostel rent' },
  ];
  for (const it of items) await call('POST', '/api/expenses', it);

  const dec = (await call('GET', '/api/expenses?month=2026-12')).json;
  assert.equal(dec.length, 3);
  assert.equal(dec[0].date, '2026-12-02'); // newest first
  assert.equal((await call('GET', '/api/expenses?category=food')).json.length, 2);
  assert.equal((await call('GET', '/api/expenses?q=GROC')).json.length, 1);

  assert.equal((await call('PUT', '/api/budgets/food', { amount: 45 })).status, 200);
  assert.equal((await call('PUT', '/api/budgets/spaceships', { amount: 1 })).status, 422);
  const s = (await call('GET', '/api/summary?month=2026-12')).json;
  assert.equal(s.totalCents, 5500);
  assert.equal(s.budgets[0].status, 'over');
  assert.equal(s.trend.length, 6);
  assert.equal(s.trend.at(-2).totalCents, 30000);

  await call('PUT', '/api/budgets/food', { amount: 0 });
  assert.deepEqual((await call('GET', '/api/budgets')).json, {});
});

test('CSV export', async (t) => {
  const { call, close } = await startServer();
  t.after(close);
  await call('POST', '/api/expenses', { ...lunch, description: 'Pizza, large' });
  const res = await call('GET', '/api/export.csv?month=2026-12');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/csv/);
  assert.match(res.headers.get('content-disposition'), /expenses-2026-12\.csv/);
  assert.equal(res.text.split('\r\n')[1], '2026-12-05,food,"Pizza, large",12.50');
});

test('static files, security headers and path traversal', async (t) => {
  const { call, close } = await startServer();
  t.after(close);
  const home = await call('GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.text, /SpendWise/);
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal((await call('GET', '/app.js')).status, 200);
  assert.notEqual((await call('GET', '/..%2Fpackage.json')).status, 200);
  assert.equal((await call('GET', '/missing.html')).status, 404);
});

test('data persists to disk atomically', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spendwise-'));
  const file = path.join(dir, 'data.json');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  const first = await startServer(new Store(file));
  await first.call('POST', '/api/expenses', lunch);
  await first.call('PUT', '/api/budgets/food', { amount: 100 });
  await first.close();

  const second = await startServer(new Store(file));
  t.after(second.close);
  assert.equal((await second.call('GET', '/api/expenses')).json.length, 1);
  assert.deepEqual((await second.call('GET', '/api/budgets')).json, { food: 10000 });
  assert.deepEqual(fs.readdirSync(dir), ['data.json']); // no temp files left behind
});
