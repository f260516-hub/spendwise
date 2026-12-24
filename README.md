# SpendWise

A full-stack **personal expense tracker** with budgets, monthly reports, a spending trend chart and CSV export. Node.js back end and vanilla JavaScript front end, with **zero dependencies**.

Built for students living on a monthly allowance: log what you spend, set a budget per category, and see at a glance where the money goes.

## Features

- Add, edit, delete and search expenses by date, category and description
- Monthly dashboard: total, count, average per day, largest expense, breakdown by category
- Category budgets with ok / warning (80%) / over status
- 6-month trend chart drawn on an HTML canvas
- CSV export (with spreadsheet formula-injection protection)
- Money stored as integer cents, so no floating-point rounding errors
- Strict validation (real calendar dates, 2-decimal amounts) with per-field error messages
- Security headers (CSP, no-sniff, frame-deny), body size limits, path-traversal protection, no `innerHTML` with user data
- Atomic file persistence (write to temp file, then rename)
- Light and dark mode
- 13 tests with Node's built-in test runner, CI on Node 18, 20 and 22

## Run it

```bash
npm start
# open http://localhost:3000
```

Settings: `PORT` (default 3000) and `SPENDWISE_DATA` (default `data/spendwise.json`).

## Test

```bash
npm test
```

## REST API

| Method | Path | Description |
|---|---|---|
| GET | `/api/expenses?month=YYYY-MM&category=&q=` | List expenses, newest first |
| POST | `/api/expenses` | Create `{amount, category, date, description}` |
| GET/PATCH/DELETE | `/api/expenses/:id` | Read / partially update / delete |
| GET | `/api/budgets` | All budgets |
| PUT | `/api/budgets/:category` | Set `{amount}` (0 removes) |
| GET | `/api/summary?month=YYYY-MM` | Dashboard data and 6-month trend |
| GET | `/api/export.csv?month=YYYY-MM` | Download as CSV |
| GET | `/api/categories` | Allowed categories |

## Project layout

```
src/
  server.js     entry point
  app.js        router, JSON handling, static files, security headers
  validate.js   input validation and money handling
  reports.js    summaries, budgets, trend, CSV
  store.js      JSON-file persistence with atomic writes
public/         HTML, CSS and front-end JavaScript
test/           unit and HTTP integration tests
```

## Built with AI

This project was built openly with AI, as part of learning to ship real software with AI tools.

- **Aoun** chose the project, set the requirements and directs the work.
- **Claude** (Anthropic's AI assistant) designed the architecture and wrote the code, the tests and this README.
- Every feature is covered by automated tests that run on every push with GitHub Actions (see `test/`).

The goal is not to pretend this was typed by hand. It's to show how to use AI to build something solid: give clear requirements, insist on tests, read and question the result, and keep it maintainable.

## License

MIT
