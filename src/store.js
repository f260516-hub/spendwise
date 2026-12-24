'use strict';
// JSON-file persistence with atomic writes (write to a temp file, then rename).

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const EMPTY = () => ({ expenses: [], budgets: {} });

class Store {
  constructor(file) {
    this.file = file;
    this.data = EMPTY();
    if (file && fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      this.data = { ...EMPTY(), ...parsed };
    }
  }

  save() {
    if (!this.file) return; // in-memory mode (tests)
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  listExpenses({ month, category, q } = {}) {
    let rows = this.data.expenses;
    if (month) rows = rows.filter((e) => e.date.startsWith(month));
    if (category) rows = rows.filter((e) => e.category === category);
    if (q) {
      const needle = q.toLowerCase();
      rows = rows.filter((e) => e.description.toLowerCase().includes(needle));
    }
    return [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  }

  getExpense(id) {
    return this.data.expenses.find((e) => e.id === id) || null;
  }

  addExpense(fields) {
    const now = new Date().toISOString();
    const expense = { id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now };
    this.data.expenses.push(expense);
    this.save();
    return expense;
  }

  updateExpense(id, fields) {
    const expense = this.getExpense(id);
    if (!expense) return null;
    Object.assign(expense, fields, { updatedAt: new Date().toISOString() });
    this.save();
    return expense;
  }

  deleteExpense(id) {
    const before = this.data.expenses.length;
    this.data.expenses = this.data.expenses.filter((e) => e.id !== id);
    const removed = this.data.expenses.length !== before;
    if (removed) this.save();
    return removed;
  }

  getBudgets() {
    return { ...this.data.budgets };
  }

  setBudget(category, amountCents) {
    if (amountCents === 0) delete this.data.budgets[category];
    else this.data.budgets[category] = amountCents;
    this.save();
    return this.getBudgets();
  }
}

module.exports = { Store };
