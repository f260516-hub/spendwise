'use strict';
// Aggregations for the dashboard: monthly summary, budget status, trends, CSV export.

const { CATEGORIES } = require('./validate');

function monthlySummary(expenses, budgets, month) {
  const inMonth = expenses.filter((e) => e.date.startsWith(month));
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
  const byDay = {};
  for (const e of inMonth) {
    byCategory[e.category] += e.amountCents;
    byDay[e.date] = (byDay[e.date] || 0) + e.amountCents;
  }
  const totalCents = inMonth.reduce((sum, e) => sum + e.amountCents, 0);
  const budgetStatus = Object.entries(budgets).map(([category, limitCents]) => {
    const spentCents = byCategory[category] || 0;
    const ratio = limitCents ? spentCents / limitCents : 0;
    return {
      category,
      limitCents,
      spentCents,
      remainingCents: limitCents - spentCents,
      percent: Math.round(ratio * 1000) / 10,
      status: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warning' : 'ok',
    };
  });
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    month,
    totalCents,
    count: inMonth.length,
    averagePerDayCents: Math.round(totalCents / daysInMonth),
    byCategory,
    byDay,
    largest: inMonth.reduce((max, e) => (!max || e.amountCents > max.amountCents ? e : max), null),
    budgets: budgetStatus,
  };
}

function trend(expenses, endMonth, months = 6) {
  const [y, m] = endMonth.split('-').map(Number);
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = d.toISOString().slice(0, 7);
    const totalCents = expenses.filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.amountCents, 0);
    out.push({ month: key, totalCents });
  }
  return out;
}

function csvEscape(value) {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // block spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(expenses) {
  const header = ['date', 'category', 'description', 'amount'];
  const rows = expenses.map((e) => [e.date, e.category, e.description, (e.amountCents / 100).toFixed(2)]);
  return [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n') + '\r\n';
}

module.exports = { monthlySummary, trend, toCsv, csvEscape };
