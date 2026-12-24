'use strict';
// Input validation. Money is stored as integer cents to avoid floating-point errors.

const CATEGORIES = ['food', 'transport', 'rent', 'utilities', 'education', 'health', 'entertainment', 'shopping', 'other'];
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

class ValidationError extends Error {
  constructor(errors) {
    super('Validation failed');
    this.errors = errors;
  }
}

function toCents(value) {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  const cents = Math.round(n * 100);
  return Math.abs(n * 100 - cents) < 1e-6 ? cents : null; // reject sub-cent amounts
}

function isRealDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return d.toISOString().slice(0, 10) === s; // rejects 2026-02-30
}

function validateExpense(body, { partial = false } = {}) {
  const errors = {};
  const out = {};
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError({ body: 'must be a JSON object' });
  }
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);

  if (has('amount') || !partial) {
    const cents = toCents(body.amount);
    if (cents === null || cents <= 0 || cents > 100_000_000_00) errors.amount = 'must be a positive amount with at most 2 decimals';
    else out.amountCents = cents;
  }
  if (has('category') || !partial) {
    if (!CATEGORIES.includes(body.category)) errors.category = `must be one of: ${CATEGORIES.join(', ')}`;
    else out.category = body.category;
  }
  if (has('date') || !partial) {
    if (typeof body.date !== 'string' || !isRealDate(body.date)) errors.date = 'must be a real date as YYYY-MM-DD';
    else out.date = body.date;
  }
  if (has('description') || !partial) {
    const d = typeof body.description === 'string' ? body.description.trim() : '';
    if (d.length < 1 || d.length > 200) errors.description = 'must be 1 to 200 characters';
    else out.description = d;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  if (partial && Object.keys(out).length === 0) throw new ValidationError({ body: 'no updatable fields given' });
  return out;
}

function validateMonth(month) {
  if (month !== undefined && !MONTH_RE.test(month)) throw new ValidationError({ month: 'must be YYYY-MM' });
  return month;
}

module.exports = { CATEGORIES, ValidationError, toCents, validateExpense, validateMonth, isRealDate };
