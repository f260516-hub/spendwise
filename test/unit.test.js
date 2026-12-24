'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toCents, validateExpense, ValidationError, isRealDate } = require('../src/validate');
const { monthlySummary, trend, toCsv, csvEscape } = require('../src/reports');

test('toCents handles decimals without float drift', () => {
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(toCents('12.34'), 1234);
  assert.equal(toCents(19.99), 1999);
  assert.equal(toCents(1.005), null); // sub-cent
  assert.equal(toCents('abc'), null);
  assert.equal(toCents(Infinity), null);
});

test('isRealDate rejects impossible dates', () => {
  assert.ok(isRealDate('2024-02-29'));
  assert.ok(!isRealDate('2026-02-29'));
  assert.ok(!isRealDate('2026-13-01'));
  assert.ok(!isRealDate('26-1-1'));
});

test('validateExpense collects every field error', () => {
  assert.throws(
    () => validateExpense({ amount: -5, category: 'cars', date: 'tomorrow', description: '' }),
    (err) => err instanceof ValidationError && Object.keys(err.errors).length === 4,
  );
  const ok = validateExpense({ amount: 5.5, category: 'food', date: '2026-12-01', description: '  Lunch  ' });
  assert.deepEqual(ok, { amountCents: 550, category: 'food', date: '2026-12-01', description: 'Lunch' });
});

test('partial validation only checks given fields', () => {
  assert.deepEqual(validateExpense({ amount: 3 }, { partial: true }), { amountCents: 300 });
  assert.throws(() => validateExpense({}, { partial: true }), ValidationError);
});

const sample = [
  { id: '1', date: '2026-11-03', category: 'food', description: 'Lunch', amountCents: 500, createdAt: 'a' },
  { id: '2', date: '2026-11-20', category: 'food', description: 'Dinner', amountCents: 1500, createdAt: 'b' },
  { id: '3', date: '2026-11-20', category: 'transport', description: 'Bus', amountCents: 200, createdAt: 'c' },
  { id: '4', date: '2026-10-01', category: 'rent', description: 'Rent', amountCents: 30000, createdAt: 'd' },
];

test('monthlySummary totals, categories and budget status', () => {
  const s = monthlySummary(sample, { food: 2000, transport: 1000, health: 500 }, '2026-11');
  assert.equal(s.totalCents, 2200);
  assert.equal(s.count, 3);
  assert.equal(s.byCategory.food, 2000);
  assert.equal(s.byDay['2026-11-20'], 1700);
  assert.equal(s.averagePerDayCents, Math.round(2200 / 30));
  assert.equal(s.largest.id, '2');
  const status = Object.fromEntries(s.budgets.map((b) => [b.category, b.status]));
  assert.deepEqual(status, { food: 'over', transport: 'ok', health: 'ok' });
});

test('trend covers N months, crossing year boundaries', () => {
  const t = trend(sample, '2027-01', 4);
  assert.deepEqual(t.map((p) => p.month), ['2026-10', '2026-11', '2026-12', '2027-01']);
  assert.deepEqual(t.map((p) => p.totalCents), [30000, 2200, 0, 0]);
});

test('CSV export escapes quotes, commas and formula injection', () => {
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('say "hi"'), '"say ""hi"""');
  assert.equal(csvEscape('=SUM(A1)'), "'=SUM(A1)");
  const csv = toCsv([sample[0]]);
  assert.equal(csv, 'date,category,description,amount\r\n2026-11-03,food,Lunch,5.00\r\n');
});
