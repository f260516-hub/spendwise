'use strict';
// Front end: plain DOM APIs, no framework. All user text is inserted with textContent (no XSS).

const $ = (id) => document.getElementById(id);
const money = (cents) => (cents / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const state = { month: new Date().toISOString().slice(0, 7), q: '' };

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
  });
  if (res.status === 204) return null;
  const data = await res.json();
  if (!res.ok) {
    const detail = data.fields ? Object.entries(data.fields).map(([k, v]) => `${k} ${v}`).join('; ') : data.error;
    throw new Error(detail);
  }
  return data;
}

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function barRow(label, value, ratio, cls) {
  const li = el('li');
  const bar = el('div', undefined, `bar ${cls || ''}`);
  const fill = el('div');
  fill.style.width = `${Math.min(100, Math.max(0, ratio * 100))}%`;
  bar.append(fill);
  li.append(el('span', label), bar, el('span', value, 'num'));
  return li;
}

function drawTrend(points) {
  const canvas = $('trend');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const max = Math.max(1, ...points.map((p) => p.totalCents));
  const pad = 28;
  const barW = (width - pad * 2) / points.length;
  const text = getComputedStyle(document.body).color;
  ctx.font = '12px system-ui';
  ctx.textAlign = 'center';
  points.forEach((p, i) => {
    const h = ((height - pad * 2) * p.totalCents) / max;
    const x = pad + i * barW + barW * 0.15;
    ctx.fillStyle = p.month === state.month ? '#3b6ef5' : '#9db4f8';
    ctx.fillRect(x, height - pad - h, barW * 0.7, h);
    ctx.fillStyle = text;
    ctx.fillText(p.month.slice(2), x + barW * 0.35, height - 8);
    if (p.totalCents) ctx.fillText(money(p.totalCents), x + barW * 0.35, height - pad - h - 4);
  });
}

async function refresh() {
  const [summary, expenses] = await Promise.all([
    api(`/api/summary?month=${state.month}`),
    api(`/api/expenses?month=${state.month}&q=${encodeURIComponent(state.q)}`),
  ]);
  $('total').textContent = money(summary.totalCents);
  $('count').textContent = summary.count;
  $('perday').textContent = money(summary.averagePerDayCents);
  $('largest').textContent = summary.largest ? money(summary.largest.amountCents) : '-';
  $('export').href = `/api/export.csv?month=${state.month}`;

  const cats = Object.entries(summary.byCategory).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  $('categories').replaceChildren(...cats.map(([c, v]) => barRow(c, money(v), summary.totalCents ? v / summary.totalCents : 0)));
  if (!cats.length) $('categories').append(el('li', 'Nothing yet', 'muted'));

  $('budgets').replaceChildren(
    ...summary.budgets.map((b) => barRow(b.category, `${b.percent}%`, b.spentCents / b.limitCents, b.status)),
  );
  if (!summary.budgets.length) $('budgets').append(el('li', 'No budgets set', 'muted'));

  drawTrend(summary.trend);

  $('rows').replaceChildren(
    ...expenses.map((e) => {
      const tr = el('tr');
      const del = el('button', 'Delete');
      del.addEventListener('click', async () => {
        await api(`/api/expenses/${e.id}`, { method: 'DELETE' });
        refresh();
      });
      const actions = el('td');
      actions.append(del);
      tr.append(el('td', e.date), el('td', e.category), el('td', e.description), el('td', money(e.amountCents), 'num'), actions);
      return tr;
    }),
  );
  $('empty').hidden = expenses.length > 0;
}

async function init() {
  const categories = await api('/api/categories');
  for (const select of [$('category'), $('budget-category')]) {
    select.replaceChildren(...categories.map((c) => { const o = el('option', c); o.value = c; return o; }));
  }
  $('month').value = state.month;
  $('expense-form').date.value = new Date().toISOString().slice(0, 10);

  $('month').addEventListener('change', (e) => { state.month = e.target.value; refresh(); });
  let timer;
  $('search').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value; refresh(); }, 200);
  });

  $('expense-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    try {
      await api('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(f.amount.value), category: f.category.value, date: f.date.value, description: f.description.value }),
      });
      $('form-error').textContent = '';
      f.amount.value = '';
      f.description.value = '';
      refresh();
    } catch (err) {
      $('form-error').textContent = err.message;
    }
  });

  $('budget-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    await api(`/api/budgets/${f.category.value}`, { method: 'PUT', body: JSON.stringify({ amount: Number(f.amount.value || 0) }) });
    f.amount.value = '';
    refresh();
  });

  refresh();
}

init();
